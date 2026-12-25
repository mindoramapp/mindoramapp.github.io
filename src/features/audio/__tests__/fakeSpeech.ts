// Stand-in for the browser's speech engine: records what is asked and lets a test decide when a
// sentence ends or fails.
import type { SpeechEngine } from "../speech";
import { isNatural } from "../voices";

export const voiceOf = (lang: string, localService = true, name = lang) =>
  ({ lang, localService, name, voiceURI: name, default: false }) as SpeechSynthesisVoice;

class FakeUtterance {
  #voice: SpeechSynthesisVoice | null = null;
  get voice() {
    return this.#voice;
  }
  /** Like the real one, which only takes voices of the browser. */
  set voice(voice) {
    if (isNatural(voice)) throw new TypeError("Failed to convert value to 'SpeechSynthesisVoice'.");
    this.#voice = voice;
  }
  lang = "";
  rate = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  constructor(public text: string) {}
}

export function createFakeSpeech(voices = [voiceOf("pt-BR")]) {
  let available = voices;
  let onVoices: (() => void) | undefined;
  const spoken: FakeUtterance[] = [];
  const calls: string[] = [];
  let refuse: string | null = null;
  const synth = {
    speak: (utterance: FakeUtterance) => {
      calls.push("speak");
      spoken.push(utterance);
      if (refuse) utterance.onerror?.({ error: refuse });
    },
    cancel: () => void calls.push("cancel"),
    getVoices: () => available,
    addEventListener: (_: string, listener: () => void) => (onVoices = listener),
    removeEventListener: () => (onVoices = undefined),
  };
  return {
    engine: { synth, Utterance: FakeUtterance } as unknown as SpeechEngine,
    synth,
    Utterance: FakeUtterance,
    spoken,
    calls,
    texts: () => spoken.map((utterance) => utterance.text),
    last: () => spoken.at(-1)!,
    end: () => spoken.at(-1)!.onend?.(),
    fail: (error: string) => spoken.at(-1)!.onerror?.({ error }),
    refuseWith: (error: string | null) => (refuse = error),
    arrive: (next: SpeechSynthesisVoice[]) => {
      available = next;
      onVoices?.();
    },
    listening: () => Boolean(onVoices),
  };
}
