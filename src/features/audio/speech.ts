// Reads a list of sentences aloud with the browser's own speech engine, one utterance per
// sentence. Written around what that engine does in practice:
//   - pause()/resume() are unreliable on Android, so pausing cancels and keeps the place, and
//     continuing says the sentence again from its start;
//   - cancel() may deliver events of the cancelled sentence later, so every utterance belongs to a
//     generation and events from an older one are ignored;
//   - speaking right after cancel() can be swallowed, so there is a short gap between them. The
//     first play has neither cancel() nor a gap: iOS only allows speech started by the tap itself;
//   - the voice list may arrive late and in parts (voiceschanged).
// Mindora's own voices come through the same engine (naturalVoice.ts); when they fail, the device's
// takes over. Browser voices that send the text to a server are never used.
import type { SummaryLine } from "./script";
import { isNatural, languageOf, pickVoice, type VoicePreference } from "./voices";

export type SpeechStatus = "idle" | "playing" | "paused" | "finished" | "error";
/** "other": Portuguese, but not Brazilian. "none": no Portuguese voice to use (or no engine). */
export type VoiceStatus = "loading" | "ready" | "other" | "none";

export interface SpeechState {
  status: SpeechStatus;
  voice: VoiceStatus;
  /** Sentence being said, or where it will continue from. */
  index: number;
  rate: number;
  preference: VoicePreference;
  /** Mindora's voice is in use, not the device's. */
  natural: boolean;
  /** Mindora's voice failed; the device's is in its place. */
  naturalFailed: boolean;
  /** How much of Mindora's voice was downloaded (0 to 1) while it is being made ready. */
  progress: number | null;
}

export interface SpeechEngine {
  synth: Pick<SpeechSynthesis, "speak" | "cancel" | "getVoices"> &
    Partial<Pick<SpeechSynthesis, "addEventListener" | "removeEventListener">>;
  Utterance: new (text: string) => SpeechSynthesisUtterance;
  /** Asks for permission to make sound, from inside a tap. */
  wake?: () => void;
  /** A sentence that will probably be said next. */
  prepare?: (text: string, voice: SpeechSynthesisVoice, rate: number) => void;
  onProgress?: (listener: (part: number | null) => void) => () => void;
  close?: () => void;
}

const GAP_AFTER_CANCEL = 150;
/** After this long without a usable voice, the panel stops saying it is still looking. */
const VOICES_TIMEOUT = 2500;

export const browserSpeech = (): SpeechEngine | null =>
  typeof window !== "undefined" &&
  "speechSynthesis" in window &&
  typeof window.SpeechSynthesisUtterance === "function"
    ? { synth: window.speechSynthesis, Utterance: window.SpeechSynthesisUtterance }
    : null;

export function createSpeechPlayer(
  engine: SpeechEngine | null,
  initialRate = 1,
  initialPreference: VoicePreference = { gender: "female", device: false },
) {
  let state: SpeechState = {
    status: "idle",
    voice: engine ? "loading" : "none",
    index: 0,
    rate: initialRate,
    preference: initialPreference,
    natural: false,
    naturalFailed: false,
    progress: null,
  };
  // Mindora's voice failed (no internet for the download, usually): the device's takes over until
  // the person chooses again or the player is reopened.
  const leaveNatural = (index: number) => {
    silence();
    voice = null;
    set({ naturalFailed: true });
    if (readVoices()) playFrom(index);
    else set({ status: "error" });
  };
  let lines: SummaryLine[] = [];
  let isPresent: (line: SummaryLine) => boolean = () => true;
  let voice: SpeechSynthesisVoice | null = null;
  let generation = 0;
  let cancelledAt = -Infinity;
  let gap: ReturnType<typeof setTimeout> | undefined;
  // Chrome may garbage-collect an utterance while it is speaking, and its end is never reported.
  let current: SpeechSynthesisUtterance | null = null;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<SpeechState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const readVoices = () => {
    const all = engine ? engine.synth.getVoices() : [];
    const device = state.preference.device || state.naturalFailed;
    const found = pickVoice(all, { ...state.preference, device });
    // The list can blink empty while it is refreshed: a reading keeps the voice it has. If that
    // voice is really gone, the engine reports an error on the next sentence.
    if (!found && voice && (state.status === "playing" || state.status === "paused")) return voice;
    voice = found;
    set({ natural: isNatural(voice) });
    if (voice) set({ voice: languageOf(voice) === "pt-br" ? "ready" : "other" });
    // Chrome lists its online voices first and the local ones up to a second later, so a list
    // without a usable voice is only final after VOICES_TIMEOUT.
    else if (state.voice !== "loading") set({ voice: "none" });
    return voice;
  };

  /** Silences whatever is being said or about to be; its late events no longer count. */
  const silence = () => {
    generation += 1;
    clearTimeout(gap);
    gap = undefined;
    if (!current) return;
    current = null;
    cancelledAt = Date.now();
    engine?.synth.cancel();
  };

  /** Next sentence, from `index` on, whose balloon is still in the map. */
  const presentFrom = (index: number, step: 1 | -1 = 1) => {
    let next = index;
    while (next >= 0 && next < lines.length && !isPresent(lines[next])) next += step;
    return next;
  };

  const say = (index: number) => {
    if (!engine || !voice) return set({ status: "error" });
    const mine = generation;
    const isMine = () => mine === generation;
    const utterance = new engine.Utterance(lines[index].text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = state.rate;
    utterance.onend = () => {
      if (!isMine()) return;
      current = null;
      playFrom(index + 1);
    };
    utterance.onerror = (event) => {
      if (!isMine()) return;
      generation += 1;
      current = null;
      // Another app or tab took the engine over: not a failure, it can go on from here.
      const interrupted = event.error === "interrupted" || event.error === "canceled";
      if (!interrupted && event.error !== "not-allowed" && isNatural(voice)) {
        return leaveNatural(index);
      }
      set({ status: interrupted ? "paused" : "error" });
    };
    current = utterance;
    engine.synth.speak(utterance);
    const following = lines[presentFrom(index + 1)];
    if (following && isMine()) engine.prepare?.(following.text, voice, state.rate);
  };

  function playFrom(index: number) {
    const next = presentFrom(index);
    if (next >= lines.length) {
      set({ status: "finished", index: 0 });
      return;
    }
    // Before speak(): a refusal ("not-allowed") can be reported from inside it.
    set({ status: "playing", index: next });
    const wait = cancelledAt + GAP_AFTER_CANCEL - Date.now();
    if (wait <= 0) return say(next);
    const mine = generation;
    gap = setTimeout(() => {
      if (mine === generation) say(next);
    }, wait);
  }

  const pause = () => {
    if (state.status !== "playing") return;
    silence();
    set({ status: "paused" });
  };

  const stop = () => {
    silence();
    if (state.status !== "idle" || state.index !== 0) set({ status: "idle", index: 0 });
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Finds the voice and follows its changes; the returned function silences and lets go. */
    attach() {
      if (!engine) return () => {};
      readVoices();
      engine.synth.addEventListener?.("voiceschanged", readVoices);
      const forget = engine.onProgress?.((progress) => set({ progress }));
      const giveUp = setTimeout(() => {
        if (state.voice === "loading") set({ voice: "none" });
      }, VOICES_TIMEOUT);
      return () => {
        clearTimeout(giveUp);
        engine.synth.removeEventListener?.("voiceschanged", readVoices);
        stop();
        engine.close?.();
        forget?.();
      };
    },
    /** Starts from the beginning. `present` tells which lines still have their balloon. */
    start(nextLines: SummaryLine[], present: (line: SummaryLine) => boolean = () => true) {
      silence();
      engine?.wake?.();
      lines = nextLines;
      isPresent = present;
      if (!readVoices() || !lines.length) return;
      playFrom(0);
    },
    /** Gets the voice ready for a reading that will probably start with this text. */
    warmUp(text: string) {
      if (voice && state.natural) engine?.prepare?.(text, voice, state.rate);
    },
    /** Continues a paused reading, or tries again after an error. */
    resume() {
      if (state.status !== "paused" && state.status !== "error") return;
      silence();
      engine?.wake?.();
      if (readVoices()) playFrom(state.index);
    },
    pause,
    stop,
    /** Previous or next sentence; keeps playing or keeps paused, as it was. */
    move(step: 1 | -1) {
      if (state.status !== "playing" && state.status !== "paused") return;
      const next = presentFrom(state.index + step, step);
      if (next < 0 || next >= lines.length) return;
      if (state.status === "paused") return set({ index: next });
      silence();
      playFrom(next);
    },
    /** Another voice; a reading goes on with it from the start of the sentence. */
    setPreference(preference: VoicePreference) {
      const playing = state.status === "playing";
      silence();
      engine?.wake?.();
      voice = null;
      set({ preference, naturalFailed: false });
      if (readVoices() && playing) playFrom(state.index);
      else if (playing) set({ status: "paused" });
    },
    setRate(rate: number) {
      set({ rate });
      if (state.status !== "playing") return;
      silence();
      playFrom(state.index);
    },
  };
}

export type SpeechPlayer = ReturnType<typeof createSpeechPlayer>;
