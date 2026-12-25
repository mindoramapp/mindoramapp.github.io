// What a newcomer runs into: the tour, keys pressed on buttons, and balloons born off screen.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MindMapEditor } from "@/components/MindMapEditor";
import { OnboardingTour } from "@/components/OnboardingTour";
import * as maps from "@/store/maps";
import { cameraFor } from "../keepInView";
import { rememberView, viewToOpen } from "../viewMemory";

vi.mock("@/store/maps", async (original) => ({
  ...(await original<typeof maps>()),
  saveMapContent: vi.fn(async (_map, version: number) => ({ status: "saved", version })),
  updateMapViewport: vi.fn(async () => {}),
}));

const owner = { id: "u1", email: "u1@example.com" };
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const topics = () => document.querySelectorAll(".react-flow__node").length;
const key = (target: Element, name: string) => fireEvent.keyDown(target, { key: name });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(extra?: React.ReactNode) {
  const map = maps.createMapFromOutline(owner, "Tema\n  Causas\n    Uma\n    Outra\n  Efeitos");
  render(
    <>
      <button type="button">Fora do mapa</button>
      <MindMapEditor
        map={map}
        mode="graph"
        orientation="horizontal"
        connectMode={false}
        setConnectMode={() => {}}
        organizeSignal={0}
        undoSignal={0}
        redoSignal={0}
      />
      {extra}
    </>,
  );
  return map;
}

describe("teclado", () => {
  it("num botão, a tecla é do botão; no mapa, cria balão", async () => {
    open();
    await wait(500);
    const before = topics();
    const outside = screen.getByRole("button", { name: "Fora do mapa" });
    for (const name of ["Enter", "Tab", "Delete"]) key(outside, name);
    await wait(100);
    expect(topics()).toBe(before);
    key(document.body, "Enter");
    await wait(100);
    expect(topics()).toBe(before + 1);
  });

  it("o tour avança com Enter, prende o Tab e fecha com Esc, sem mexer no mapa", async () => {
    const onDone = vi.fn();
    open(<OnboardingTour userId="u1" onDone={onDone} />);
    await wait(500);
    const before = topics();
    const next = screen.getByRole("button", { name: "Próximo" });
    expect(document.activeElement).toBe(next);
    for (const target of [next, document.body]) key(target, "Enter");
    key(next, "Tab");
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    await wait(100);
    expect(topics()).toBe(before);
    key(document.activeElement!, "Escape");
    await wait(500);
    expect(onDone).toHaveBeenCalled();
  });
});

describe("câmera", () => {
  const screenSize = { width: 900, height: 700 };
  const box = { x: 100, y: 200, width: 150, height: 40 };
  const camera = { x: 0, y: 0, zoom: 1 };

  it("não se move se o balão já está à vista", () => {
    expect(cameraFor(box, camera, screenSize)).toBeNull();
  });
  it("anda só o necessário para mostrar o balão inteiro", () => {
    const moved = cameraFor({ ...box, x: 860 }, camera, screenSize)!;
    expect(moved).toEqual({ zoom: 1, x: 900 - 28 - 1010, y: 0 });
    expect(cameraFor({ ...box, x: 860 }, moved, screenSize)).toBeNull();
  });
  it("no celular, aproxima até dar para ler", () => {
    const phone = { width: 375, height: 700 };
    const near = cameraFor(box, { x: 0, y: 0, zoom: 0.4 }, phone, 0.9)!;
    expect(near.zoom).toBe(0.9);
    expect(cameraFor(box, near, phone, 0.9)).toBeNull();
  });
});

describe("visão do mapa", () => {
  it("mapa novo abre em Árvore; os outros, como foram deixados", () => {
    const map = open();
    const fresh = { id: "novo", mode: "brainstorm" as const, nodes: map.nodes.slice(0, 1) };
    expect(viewToOpen(fresh)).toBe("tree");
    const free = { id: "livre", mode: "brainstorm" as const, nodes: map.nodes };
    expect(viewToOpen(free)).toBe("graph");
    rememberView("livre", "tree");
    expect(viewToOpen(free)).toBe("tree");
  });
});
