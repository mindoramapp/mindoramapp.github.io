// Mindora's own voices (a woman and a man), offered to the player next to the browser's as if they
// were two more of them. The sound is made on the device by broca/worker.ts and played with
// Web Audio.
import type { VoiceAnswer, VoiceRequest } from "./broca/messages";
import type { SpeechEngine } from "./speech";
import { isNatural, NATURAL_VOICES } from "./voices";

const SAMPLE_RATE = 24000;
/** Pause after a sentence, in seconds. */
const BREATH = 0.25;
/** Sentences kept, for going back or listening again. */
const KEPT = 12;

const READY_KEY = "mindora-audio-natural";

/** Whether the voice was already downloaded on this device. */
export function wasDownloaded(): boolean {
  try {
    return window.localStorage.getItem(READY_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberDownload() {
  try {
    window.localStorage.setItem(READY_KEY, "1");
  } catch {
    // Storage blocked: the note about the download shows again.
  }
}

interface Job {
  request: VoiceRequest;
  resolve: (samples: Float32Array<ArrayBuffer>) => void;
  reject: (reason: Error) => void;
}

/** Asks the worker for one sentence at a time, so those no longer wanted can be dropped. */
function createSynthesizer(newWorker: () => Worker, onProgress: (part: number | null) => void) {
  let worker: Worker | null = null;
  let running: Job | null = null;
  let waiting: Job[] = [];
  const clips = new Map<string, Promise<Float32Array<ArrayBuffer>>>();

  const next = () => {
    if (running || !waiting.length) return;
    running = waiting.shift()!;
    if (!worker) {
      worker = newWorker();
      onProgress(0);
      worker.onmessage = ({ data }: MessageEvent<VoiceAnswer>) => {
        if (data.type === "progress") return onProgress(data.part);
        if (data.type === "ready") {
          rememberDownload();
          return onProgress(null);
        }
        const job = running;
        running = null;
        if (data.type === "samples") job?.resolve(data.samples);
        else {
          onProgress(null);
          job?.reject(new Error(data.reason));
        }
        next();
      };
      worker.onerror = () => close("worker");
    }
    worker.postMessage(running.request);
  };

  function close(reason = "closed") {
    worker?.terminate();
    worker = null;
    const jobs = [...(running ? [running] : []), ...waiting];
    running = null;
    waiting = [];
    clips.clear();
    onProgress(null);
    jobs.forEach((job) => job.reject(new Error(reason)));
  }

  return {
    clip(request: VoiceRequest) {
      const key = JSON.stringify(request);
      const known = clips.get(key);
      if (known) return known;
      const made = new Promise<Float32Array<ArrayBuffer>>((resolve, reject) => {
        waiting.push({ request, resolve, reject });
      });
      clips.set(key, made);
      made.catch(() => clips.get(key) === made && clips.delete(key));
      if (clips.size > KEPT) clips.delete(clips.keys().next().value!);
      next();
      return made;
    },
    dropWaiting() {
      const dropped = waiting;
      waiting = [];
      dropped.forEach((job) => job.reject(new Error("dropped")));
    },
    close,
  };
}

const startWorker = () =>
  new Worker(new URL("./broca/worker.ts", import.meta.url), { type: "module" });

const isSupported = () =>
  typeof Worker !== "undefined" &&
  typeof WebAssembly !== "undefined" &&
  typeof AudioContext !== "undefined";

/** The browser's own utterance only takes the browser's own voices. */
class PlainUtterance {
  voice: SpeechSynthesisVoice | null = null;
  lang = "";
  rate = 1;
  onstart: SpeechSynthesisUtterance["onstart"] = null;
  onend: SpeechSynthesisUtterance["onend"] = null;
  onerror: SpeechSynthesisUtterance["onerror"] = null;
  constructor(public text: string) {}
}

/** The browser's engine plus Mindora's voices; just the browser's where they can't run. */
export function withNaturalVoices(
  browser: SpeechEngine | null,
  supported = isSupported(),
  newWorker: () => Worker = startWorker,
): SpeechEngine | null {
  if (!supported) return browser;

  const progressListeners = new Set<(part: number | null) => void>();
  const synthesizer = createSynthesizer(newWorker, (part) =>
    progressListeners.forEach((listener) => listener(part)),
  );
  let context: AudioContext | null = null;
  let speaking: SpeechSynthesisUtterance | null = null;
  let source: AudioBufferSourceNode | null = null;
  let breath: ReturnType<typeof setTimeout> | undefined;

  const fail = (utterance: SpeechSynthesisUtterance, error: string) => {
    if (speaking !== utterance) return;
    hush();
    utterance.onerror?.({ error } as SpeechSynthesisErrorEvent);
  };

  const hush = () => {
    speaking = null;
    clearTimeout(breath);
    if (source) {
      source.onended = null;
      source.stop();
      source = null;
    }
  };

  // Kept because Chrome may garbage-collect an utterance while it is speaking.
  let inBrowser: SpeechSynthesisUtterance | null = null;
  const speakInBrowser = ({
    text,
    voice,
    lang,
    rate,
    onend,
    onerror,
  }: SpeechSynthesisUtterance) => {
    if (!browser) return;
    inBrowser = Object.assign(new browser.Utterance(text), { voice, lang, rate, onend, onerror });
    browser.synth.speak(inBrowser);
  };

  const requestOf = (text: string, voice: SpeechSynthesisVoice, rate: number): VoiceRequest => ({
    text,
    male: voice === NATURAL_VOICES.male,
    rate,
  });

  /** Phones only allow sound that starts from a tap, so this runs inside it. */
  const wake = () => {
    if (!context) {
      // iPhone: play like music, even with the ringer switched off.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
      context = new AudioContext();
      context.onstatechange = () => {
        // A call or another app took the sound over.
        if (source && speaking && context?.state !== "running") fail(speaking, "interrupted");
      };
    }
    if (context.state !== "running") void context.resume().catch(() => {});
    return context;
  };

  const speak = async (utterance: SpeechSynthesisUtterance) => {
    const audio = wake();
    speaking = utterance;
    try {
      const samples = await synthesizer.clip(
        requestOf(utterance.text, utterance.voice!, utterance.rate),
      );
      if (speaking !== utterance) return;
      if (audio.state !== "running") {
        // Never settles when the browser doesn't allow sound yet.
        await Promise.race([audio.resume(), new Promise((done) => setTimeout(done, 1000))]);
        if (speaking !== utterance) return;
        if ((audio.state as AudioContextState) !== "running") return fail(utterance, "not-allowed");
      }
      const buffer = audio.createBuffer(1, samples.length, SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.onended = () => {
        source = null;
        breath = setTimeout(
          () => {
            if (speaking !== utterance) return;
            speaking = null;
            utterance.onend?.({} as SpeechSynthesisEvent);
          },
          (BREATH * 1000) / utterance.rate,
        );
      };
      source.start();
      utterance.onstart?.({} as SpeechSynthesisEvent);
    } catch {
      fail(utterance, "synthesis-failed");
    }
  };

  return {
    synth: {
      getVoices: () => [
        NATURAL_VOICES.female,
        NATURAL_VOICES.male,
        ...(browser?.synth.getVoices() ?? []),
      ],
      speak: (utterance) => {
        if (isNatural(utterance.voice)) void speak(utterance);
        else speakInBrowser(utterance);
      },
      cancel: () => {
        hush();
        synthesizer.dropWaiting();
        browser?.synth.cancel();
      },
      addEventListener: (...args: Parameters<SpeechSynthesis["addEventListener"]>) =>
        browser?.synth.addEventListener?.(...args),
      removeEventListener: (...args: Parameters<SpeechSynthesis["removeEventListener"]>) =>
        browser?.synth.removeEventListener?.(...args),
    },
    Utterance: PlainUtterance as unknown as SpeechEngine["Utterance"],
    wake,
    prepare: (text, voice, rate) => {
      if (isNatural(voice)) synthesizer.clip(requestOf(text, voice, rate)).catch(() => {});
    },
    onProgress: (listener) => {
      progressListeners.add(listener);
      return () => void progressListeners.delete(listener);
    },
    close: () => {
      hush();
      synthesizer.close();
      void context?.close().catch(() => {});
      context = null;
    },
  };
}
