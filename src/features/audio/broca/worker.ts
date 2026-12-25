// Runs the voice off the main thread: downloads it once (the service worker keeps it) and turns
// one text at a time into sound.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import modelUrl from "./tiny-broca.onnx?url";
import { toLetters } from "./letters";
import type { VoiceAnswer, VoiceRequest } from "./messages";

const MODEL_BYTES = 21_377_373;
/** The model takes 512 letters at a time. */
const MAX_LETTERS = 500;

const answer = (message: VoiceAnswer, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer });

async function download(): Promise<Uint8Array> {
  const response = await fetch(modelUrl);
  if (!response.ok || !response.body) throw new Error(`voice: ${response.status}`);
  const reader = response.body.getReader();
  const bytes = new Uint8Array(MODEL_BYTES);
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value, received);
    received += value.length;
    answer({ type: "progress", part: received / MODEL_BYTES });
  }
  if (received !== MODEL_BYTES) throw new Error("voice: incomplete download");
  return bytes;
}

async function load() {
  // GitHub Pages can't send the headers that threads need.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  return ort.InferenceSession.create(await download(), { executionProviders: ["wasm"] });
}

let session: ReturnType<typeof load> | undefined;

async function speak(text: string, male: boolean, rate: number): Promise<Float32Array[]> {
  const { ids, stress } = toLetters(text);
  const words = text.split(" ");
  if (ids.length > MAX_LETTERS && words.length > 1) {
    const half = Math.ceil(words.length / 2);
    return [
      ...(await speak(words.slice(0, half).join(" "), male, rate)),
      ...(await speak(words.slice(half).join(" "), male, rate)),
    ];
  }
  const integers = (values: number[]) => BigInt64Array.from(values, BigInt);
  const one = (value: number) => new ort.Tensor("float32", [value], [1]);
  const { audio } = await (
    await session!
  ).run({
    tokens: new ort.Tensor("int64", integers(ids), [1, ids.length]),
    stress: new ort.Tensor("int64", integers(stress), [1, ids.length]),
    voice: new ort.Tensor("int64", integers([male ? 1 : 0]), [1]),
    speed: one(rate),
    pitch_shift: one(0),
    pitch_range: one(1),
  });
  return [audio.data as Float32Array];
}

self.onmessage = async ({ data }: MessageEvent<VoiceRequest>) => {
  try {
    session ??= load();
    await session;
    answer({ type: "ready" });
    const parts = await speak(data.text, data.male, data.rate);
    const samples = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      samples.set(part, offset);
      offset += part.length;
    }
    // A few sentences come out louder than the speaker's limit, which would crackle.
    const peak = samples.reduce((highest, value) => Math.max(highest, Math.abs(value)), 0);
    if (peak > 0.95) samples.forEach((value, i) => (samples[i] = (value * 0.95) / peak));
    answer({ type: "samples", samples }, [samples.buffer]);
  } catch (error) {
    session = undefined;
    answer({ type: "failed", reason: String(error) });
  }
};
