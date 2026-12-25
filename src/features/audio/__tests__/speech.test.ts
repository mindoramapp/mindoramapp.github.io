import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSpeechPlayer } from "../speech";
import { pickVoice } from "../voices";
import { createFakeSpeech, voiceOf } from "./fakeSpeech";

const LINES = ["Um.", "Dois.", "Três."].map((text, index) => ({ nodeId: `n${index}`, text }));

function open(voices?: SpeechSynthesisVoice[]) {
  const speech = createFakeSpeech(voices);
  const player = createSpeechPlayer(speech.engine);
  const detach = player.attach();
  return { speech, player, detach };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("escolha da voz", () => {
  it("prefere pt-BR local, aceita pt_BR e usa outro português local só como alternativa", () => {
    const br = voiceOf("pt_BR");
    const pt = voiceOf("pt-PT");
    expect(pickVoice([voiceOf("en-US"), pt, br])).toBe(br);
    expect(pickVoice([voiceOf("en-US"), pt])).toBe(pt);
    expect(open([pt]).player.getState().voice).toBe("other");
  });

  it("nunca usa voz que o navegador declara remota", () => {
    const remote = voiceOf("pt-BR", false, "Google português do Brasil");
    expect(pickVoice([remote])).toBeNull();
    const { speech, player } = open([remote]);
    player.start(LINES);
    // The local voices may still be on their way.
    expect(player.getState().voice).toBe("loading");
    vi.advanceTimersByTime(3000);
    expect(player.getState().voice).toBe("none");
    player.start(LINES);
    expect(speech.spoken).toHaveLength(0);
  });

  it("espera vozes que chegam depois e desiste de esperar se não vierem", () => {
    const { speech, player } = open([]);
    expect(player.getState().voice).toBe("loading");
    vi.advanceTimersByTime(3000);
    expect(player.getState().voice).toBe("none");
    speech.arrive([voiceOf("pt-BR")]);
    expect(player.getState().voice).toBe("ready");
    player.start(LINES);
    expect(speech.last().voice?.lang).toBe("pt-BR");
  });

  it("sem motor de voz, informa e não quebra", () => {
    const player = createSpeechPlayer(null);
    player.attach()();
    player.start(LINES);
    expect(player.getState()).toMatchObject({ voice: "none", status: "idle" });
  });
});

describe("leitura", () => {
  it("fala na hora do toque, sem cancelar antes (iOS), frase a frase até o fim", () => {
    const { speech, player } = open();
    player.start(LINES);
    expect(speech.calls).toEqual(["speak"]);
    speech.end();
    speech.end();
    expect(player.getState()).toMatchObject({ status: "playing", index: 2 });
    speech.end();
    expect(speech.texts()).toEqual(["Um.", "Dois.", "Três."]);
    expect(player.getState()).toMatchObject({ status: "finished", index: 0 });
  });

  it("pausar guarda o lugar e continuar repete a frase", () => {
    const { speech, player } = open();
    player.start(LINES);
    speech.end();
    player.pause();
    expect(player.getState()).toMatchObject({ status: "paused", index: 1 });
    vi.advanceTimersByTime(1000);
    player.resume();
    expect(speech.texts()).toEqual(["Um.", "Dois.", "Dois."]);
  });

  it("ignora eventos atrasados da fala cancelada", () => {
    const { speech, player } = open();
    player.start(LINES);
    const old = speech.last();
    player.pause();
    old.onend?.();
    old.onerror?.({ error: "canceled" });
    expect(player.getState()).toMatchObject({ status: "paused", index: 0 });
    player.resume();
    old.onend?.();
    vi.advanceTimersByTime(200);
    expect(player.getState()).toMatchObject({ status: "playing", index: 0 });
    expect(speech.texts()).toEqual(["Um.", "Um."]);
  });

  it("depois de cancelar, espera um instante antes de falar", () => {
    const { speech, player } = open();
    player.start(LINES);
    player.move(1);
    expect(speech.calls).toEqual(["speak", "cancel"]);
    vi.advanceTimersByTime(200);
    expect(speech.texts()).toEqual(["Um.", "Dois."]);
  });

  it("cliques rápidos deixam uma única fala, a última", () => {
    const { speech, player } = open();
    player.start(LINES);
    player.move(1);
    player.move(1);
    player.move(-1);
    player.pause();
    player.resume();
    vi.advanceTimersByTime(1000);
    expect(speech.texts()).toEqual(["Um.", "Dois."]);
    expect(player.getState()).toMatchObject({ status: "playing", index: 1 });
  });

  it("parar volta ao início e nada mais é dito", () => {
    const { speech, player } = open();
    player.start(LINES);
    player.move(1);
    player.stop();
    vi.advanceTimersByTime(1000);
    expect(speech.texts()).toEqual(["Um."]);
    expect(player.getState()).toMatchObject({ status: "idle", index: 0 });
  });

  it("recusa informada dentro do próprio speak() vira erro, e dá para tentar de novo", () => {
    const { speech, player } = open();
    speech.refuseWith("not-allowed");
    player.start(LINES);
    expect(player.getState().status).toBe("error");
    speech.refuseWith(null);
    player.resume();
    expect(player.getState().status).toBe("playing");
  });

  it("interrupção de fora do app só pausa", () => {
    const { speech, player } = open();
    player.start(LINES);
    speech.fail("interrupted");
    expect(player.getState().status).toBe("paused");
  });

  it("pula as frases de balões apagados", () => {
    const { speech, player } = open();
    player.start(LINES, (line) => line.nodeId !== "n1");
    speech.end();
    expect(speech.texts()).toEqual(["Um.", "Três."]);
    player.move(-1);
    vi.advanceTimersByTime(200);
    expect(player.getState().index).toBe(0);
  });

  it("mudar a velocidade recomeça a frase na nova velocidade", () => {
    const { speech, player } = open();
    player.start(LINES);
    player.setRate(1.5);
    vi.advanceTimersByTime(200);
    expect(speech.last()).toMatchObject({ text: "Um.", rate: 1.5 });
  });

  it("lista de vozes que some no meio não deixa a leitura muda", () => {
    const { speech, player } = open();
    player.start(LINES);
    speech.arrive([]);
    speech.end();
    expect(speech.texts()).toEqual(["Um.", "Dois."]);
    expect(speech.last().voice?.lang).toBe("pt-BR");
    player.pause();
    speech.arrive([]);
    player.resume();
    vi.advanceTimersByTime(200);
    expect(speech.last().text).toBe("Dois.");
    // The voice is really gone: the engine says so, and the player shows it.
    speech.fail("voice-unavailable");
    expect(player.getState().status).toBe("error");
    player.resume();
    expect(player.getState()).toMatchObject({ status: "error", voice: "none" });
  });

  it("ao soltar, silencia e deixa de ouvir o navegador", () => {
    const { speech, player, detach } = open();
    player.start(LINES);
    detach();
    expect(speech.calls).toEqual(["speak", "cancel"]);
    expect(speech.listening()).toBe(false);
    expect(player.getState().status).toBe("idle");
  });
});
