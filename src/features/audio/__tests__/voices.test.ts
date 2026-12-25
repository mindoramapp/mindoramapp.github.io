import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSpeechPlayer } from "../speech";
import {
  genderOf,
  loadVoicePreference,
  pickVoice,
  saveVoicePreference,
  voiceOffer,
  type Gender,
} from "../voices";
import { createFakeSpeech, voiceOf } from "./fakeSpeech";

const local = (name: string) => voiceOf("pt-BR", true, name);
const remote = (name: string) => voiceOf("pt-BR", false, name);
const wants = (gender: Gender | null, online = false) => ({ gender, online });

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
  remote("Microsoft Antonio Online (Natural) - Portuguese (Brazil)"),
];
const apple = [local("Eddy (Português (Brasil))"), local("Luciana"), local("Felipe (Enhanced)")];

describe("escolha da voz", () => {
  it("reconhece mulher e homem pelo nome", () => {
    expect(linux.map(genderOf)).toEqual(["female", "male", "female", "male"]);
    expect(edge.map(genderOf)).toEqual(["female", "male", "female", "male"]);
    expect(apple.map(genderOf)).toEqual(["male", "female", "male"]);
    expect(genderOf(local("pt-br-x-afs-local"))).toBeNull();
  });

  it("dá a mais natural do gênero pedido, sem usar as online sem permissão", () => {
    expect(pickVoice(linux)).toBe(linux[3]);
    expect(pickVoice(linux, wants("female"))).toBe(linux[2]);
    expect(pickVoice(linux, wants("female", true))).toBe(linux[0]);
    expect(pickVoice(edge, wants("male"))).toBe(edge[1]);
    expect(pickVoice(edge, wants("male", true))).toBe(edge[3]);
    expect(pickVoice(apple)).toBe(apple[2]);
    expect(pickVoice(apple, wants("female"))).toBe(apple[1]);
  });

  it("sem voz do gênero pedido, usa a que houver", () => {
    expect(pickVoice([apple[1]], wants("male"))).toBe(apple[1]);
    expect(voiceOffer([apple[1]], false)).toEqual({ female: true, male: false, online: false });
    expect(voiceOffer(linux, false)).toEqual({ female: true, male: true, online: true });
  });
});

describe("preferência", () => {
  beforeEach(() => localStorage.clear());
  it("fica guardada no aparelho; online começa desligada", () => {
    expect(loadVoicePreference()).toEqual(wants(null));
    saveVoicePreference(wants("male", true));
    expect(loadVoicePreference()).toEqual(wants("male", true));
    localStorage.setItem("mindora-audio-voice", "{quebrado");
    expect(loadVoicePreference()).toEqual(wants(null));
  });
});

describe("troca durante a leitura", () => {
  const lines = ["Um.", "Dois."].map((text, i) => ({ nodeId: String(i), text }));
  it("continua da mesma frase com a outra voz", () => {
    vi.useFakeTimers();
    const speech = createFakeSpeech(edge);
    const player = createSpeechPlayer(speech.engine);
    player.attach();
    player.start(lines);
    speech.end();
    player.setPreference(wants("male"));
    vi.advanceTimersByTime(200);
    expect(speech.last()).toMatchObject({ text: "Dois.", voice: edge[1] });
    vi.useRealTimers();
  });

  it("sem internet, a voz online dá lugar à do aparelho na mesma frase", () => {
    const speech = createFakeSpeech(edge);
    const player = createSpeechPlayer(speech.engine, 1, wants("female", true));
    player.attach();
    player.start(lines);
    expect(speech.last().voice).toBe(edge[2]);
    expect(player.getState().online).toBe(true);
    speech.fail("network");
    expect(speech.last()).toMatchObject({ text: "Um.", voice: edge[0] });
    expect(player.getState()).toMatchObject({
      status: "playing",
      online: false,
      onlineFailed: true,
    });
  });

  it("voz online que não começa também dá lugar à do aparelho; a que começou, não", () => {
    vi.useFakeTimers();
    const speech = createFakeSpeech(edge);
    const player = createSpeechPlayer(speech.engine, 1, wants("female", true));
    player.attach();
    player.start(lines);
    speech.last().onstart?.();
    vi.advanceTimersByTime(20000);
    expect(speech.last().voice).toBe(edge[2]);
    speech.end();
    vi.advanceTimersByTime(7000);
    expect(speech.last()).toMatchObject({ text: "Dois.", voice: edge[0] });
    vi.useRealTimers();
  });

  it("falta de voz online do gênero pedido não conta como falha", () => {
    const player = createSpeechPlayer(createFakeSpeech(linux).engine, 1, wants("male", true));
    player.attach();
    expect(player.getState()).toMatchObject({ online: false, onlineFailed: false });
  });
});
