import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchForRetry } from "../saveRetry";
import { createBlankMap, isUnframed } from "@/store/maps";

describe("reenvio depois de uma falha", () => {
  let failing = true;
  const retry = vi.fn();
  let stop = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    failing = true;
    retry.mockClear();
    stop = watchForRetry(() => failing, retry);
  });
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reenvia assim que a conexão volta", () => {
    window.dispatchEvent(new Event("online"));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("tenta de novo de tempos em tempos, mesmo sem o navegador avisar", () => {
    vi.advanceTimersByTime(29_000);
    expect(retry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("não tenta sem falha pendente, sem conexão ou com a aba escondida", () => {
    failing = false;
    window.dispatchEvent(new Event("online"));
    failing = true;
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.advanceTimersByTime(30_000);
    onLine.mockReturnValue(true);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    vi.advanceTimersByTime(30_000);
    expect(retry).not.toHaveBeenCalled();
  });

  it("para ao sair do editor", () => {
    stop();
    window.dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(60_000);
    expect(retry).not.toHaveBeenCalled();
  });
});

describe("enquadramento de mapa novo", () => {
  it("só o mapa que ninguém moveu é enquadrado ao abrir", () => {
    const map = createBlankMap({ id: "u1", email: "u1@example.com" }, "Mapa");
    expect(isUnframed(map.viewport)).toBe(true);
    expect(isUnframed({ x: 120, y: 0, zoom: 1 })).toBe(false);
    expect(isUnframed({ x: 0, y: 0, zoom: 0.8 })).toBe(false);
  });
});
