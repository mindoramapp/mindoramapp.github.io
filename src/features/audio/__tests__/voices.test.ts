import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceAnswer, VoiceRequest } from "../broca/messages";
import { withNaturalVoices } from "../naturalVoice";
import { createSpeechPlayer } from "../speech";
import {
  genderOf,
  loadVoicePreference,
  NATURAL_VOICES,
  pickVoice,
  saveVoicePreference,
  type Gender,
} from "../voices";
import { createFakeSpeech, voiceOf } from "./fakeSpeech";

const local = (name: string) => voiceOf("pt-BR", true, name);
const remote = (name: string) => voiceOf("pt-BR", false, name);
const wants = (gender: Gender, device = false) => ({ gender, device });

// As listed by Chrome on Linux, Edge on Windows and Safari.
const linux = [
  remote("Google português do Brasil"),
  local("Portuguese (Brazil)+Antonio espeak-ng"),
  local("Portuguese (Brazil)+female1 espeak-ng"),
  local("Portuguese (Brazil) espeak-ng"),
];
const edge = [
  local("Microsoft Maria - Portuguese (Brazil)"),
  local("Microsoft Daniel - Portuguese (Brazil)"),
  remote("Microsoft Francisca Online (Natural) - Portuguese (Brazil)"),
];
const apple = [local("Eddy (Português (Brasil))"), local("Luciana"), local("Felipe (Enhanced)")];
const own = [NATURAL_VOICES.female, NATURAL_VOICES.male];

describe("escolha da voz", () => {
  it("reconhece mulher e homem pelo nome", () => {
    expect(linux.slice(1).map(genderOf)).toEqual(["male", "female", "male"]);
    expect(edge.map(genderOf)).toEqual(["female", "male", "female"]);
    expect(apple.map(genderOf)).toEqual(["male", "female", "male"]);
    expect(genderOf(local("pt-br-x-afs-local"))).toBeNull();
  });

  it("usa a do Mindora; sem ela, a mais natural do aparelho, nunca as online", () => {
    expect(pickVoice([...edge, ...own])).toBe(NATURAL_VOICES.female);
    expect(pickVoice([...edge, ...own], wants("male"))).toBe(NATURAL_VOICES.male);
    expect(pickVoice([...edge, ...own], wants("male", true))).toBe(edge[1]);
    expect(pickVoice(linux)).toBe(linux[2]);
    expect(pickVoice(linux, wants("male"))).toBe(linux[3]);
    expect(pickVoice(apple, wants("male"))).toBe(apple[2]);
    expect(pickVoice([apple[1]], wants("male"))).toBe(apple[1]);
    expect(pickVoice([edge[2]])).toBeNull();
  });
});

describe("preferência", () => {
  beforeEach(() => localStorage.clear());
  it("fica guardada no aparelho e começa pela voz de mulher do Mindora", () => {
    expect(loadVoicePreference()).toEqual(wants("female"));
    saveVoicePreference(wants("male", true));
    expect(loadVoicePreference()).toEqual(wants("male", true));
    // As saved by the previous version.
    localStorage.setItem("mindora-audio-voice", '{"gender":"male","online":true}');
    expect(loadVoicePreference()).toEqual(wants("male"));
    localStorage.setItem("mindora-audio-voice", "{quebrado");
    expect(loadVoicePreference()).toEqual(wants("female"));
  });

  it("economia de dados ligada: começa pela do aparelho", () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    expect(loadVoicePreference()).toEqual(wants("female", true));
    vi.unstubAllGlobals();
  });
});

/** Worker and Web Audio stand-ins: a test decides when a sentence is made and when it ends. */
function setup() {
  const asked: VoiceRequest[] = [];
  const played: { onended: (() => void) | null; stop: () => void }[] = [];
  let worker: { onmessage?: (event: { data: VoiceAnswer }) => void } = {};
  const terminate = vi.fn();
  const newWorker = () => {
    worker = { postMessage: (request: VoiceRequest) => asked.push(request), terminate } as never;
    return worker as unknown as Worker;
  };
  class FakeContext {
    state = "running";
    destination = {};
    resume = async () => {};
    close = async () => {};
    createBuffer = () => ({ copyToChannel() {} });
    createBufferSource = () => {
      const source = { onended: null, connect() {}, start() {}, stop: vi.fn() };
      played.push(source);
      return source;
    };
  }
  vi.stubGlobal("AudioContext", FakeContext);
  const browser = createFakeSpeech(edge);
  const player = createSpeechPlayer(withNaturalVoices(browser.engine, true, newWorker));
  const detach = player.attach();
  const reply = async (data: VoiceAnswer) => {
    worker.onmessage!({ data });
    await vi.advanceTimersByTimeAsync(0);
  };
  return { asked, played, browser, player, detach, reply, terminate };
}
const samples = (): VoiceAnswer => ({ type: "samples", samples: new Float32Array(10) });
const lines = ["Um.", "Dois.", "Três."].map((text, i) => ({ nodeId: String(i), text }));

describe("voz do Mindora", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    return () => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    };
  });

  it("só baixa ao tocar, mostra o progresso e prepara a frase seguinte", async () => {
    const { asked, played, player, reply, detach, terminate } = setup();
    expect(asked).toEqual([]);
    player.start(lines);
    expect(asked).toEqual([{ text: "Um.", male: false, rate: 1 }]);
    await reply({ type: "progress", part: 0.4 });
    expect(player.getState()).toMatchObject({ status: "playing", natural: true, progress: 0.4 });
    await reply({ type: "ready" });
    await reply(samples());
    expect(player.getState().progress).toBeNull();
    expect(played).toHaveLength(1);
    expect(asked.map((request) => request.text)).toEqual(["Um.", "Dois."]);
    await reply(samples());
    played[0].onended!();
    await vi.advanceTimersByTimeAsync(300);
    expect(played).toHaveLength(2);
    expect(player.getState().index).toBe(1);
    detach();
    expect(terminate).toHaveBeenCalled();
    expect(played[1].stop).toHaveBeenCalled();
  });

  it("preparar antes de tocar não faz som nem repete o trabalho", async () => {
    const { asked, played, player, reply } = setup();
    player.warmUp("Um.");
    await reply({ type: "ready" });
    await reply(samples());
    expect(played).toHaveLength(0);
    player.start(lines);
    await vi.advanceTimersByTimeAsync(0);
    expect(played).toHaveLength(1);
    expect(asked.map((request) => request.text)).toEqual(["Um.", "Dois."]);
  });

  it("sem internet, a do aparelho assume na mesma frase", async () => {
    const { browser, player, reply } = setup();
    player.start(lines);
    await reply({ type: "failed", reason: "offline" });
    await vi.advanceTimersByTimeAsync(300);
    expect(browser.last()).toMatchObject({ text: "Um.", voice: edge[0] });
    expect(player.getState()).toMatchObject({
      status: "playing",
      natural: false,
      naturalFailed: true,
    });
  });

  it("trocar para homem no meio continua da mesma frase", async () => {
    const { asked, played, player, reply } = setup();
    player.start(lines);
    await reply({ type: "ready" });
    await reply(samples());
    player.setPreference(wants("male"));
    expect(played[0].stop).toHaveBeenCalled();
    await reply(samples());
    await vi.advanceTimersByTimeAsync(300);
    expect(asked.at(-1)).toEqual({ text: "Um.", male: true, rate: 1 });
  });

  it("pausar durante o download não deixa a voz começar sozinha", async () => {
    const { played, player, reply } = setup();
    player.start(lines);
    player.pause();
    await reply({ type: "ready" });
    await reply(samples());
    expect(played).toHaveLength(0);
    expect(player.getState().status).toBe("paused");
  });
});
