import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MindMap } from "@/store/maps";
import { saveExamDate, saveReviewState } from "../api";
import { ReviewSession } from "../components/ReviewSession";
import { dayKey } from "../exam";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#mapa">{children}</a>,
}));
vi.mock("../api", () => ({
  saveReviewState: vi.fn(() => Promise.resolve()),
  saveExamDate: vi.fn((map: MindMap) => Promise.resolve(map)),
}));

const node = (id: string, y: number, isRoot = false) => ({
  id,
  type: "mind",
  position: { x: isRoot ? 0 : 200, y },
  data: { label: id, isRoot },
});
const map = {
  id: "m1",
  ownerId: "u1",
  ownerEmail: "a@b.test",
  title: "Células",
  nodes: [node("Célula", 0, true), node("Núcleo", 0), node("Membrana", 50)],
  edges: ["Núcleo", "Membrana"].map((target) => ({
    id: target,
    source: "Célula",
    target,
    data: { kind: "tree" },
  })),
} as unknown as MindMap;

const key = (value: string) => fireEvent.keyDown(document.body, { key: value });
const button = (name: RegExp) => screen.getByRole("button", { name });
// Without a real screen ReactFlow never measures the topics and keeps them hidden: look by label.
const covered = () => screen.queryAllByLabelText(/Ideia coberta/);
const drawn = () => waitFor(() => expect(covered()).toHaveLength(2), { timeout: 8000 });
const open = () => render(<ReviewSession map={map} userId="u1" initialStates={new Map()} />);

beforeEach(() => {
  window.localStorage.clear();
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
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("revisar no mapa", () => {
  it("cobre as respostas, revela uma a uma e só então pede a nota", async () => {
    open();
    expect(screen.getByRole("radio", { name: /No mapa/ }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(button(/Começar revisão/));
    await drawn();
    key("3");
    expect(saveReviewState).not.toHaveBeenCalled();

    fireEvent.click(covered()[0]);
    expect(covered()).toHaveLength(1);
    expect(screen.getByText("Falta 1 ideia.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Como foi?" })).toBeNull();
    key(" ");
    expect(covered()).toHaveLength(0);
    key("3");
    expect(saveReviewState).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Revisão concluída")).toBeTruthy();
  });

  it("o Espaço num botão em foco é do botão, não vale por dois", async () => {
    open();
    fireEvent.click(button(/Começar revisão/));
    await drawn();
    fireEvent.keyDown(button(/Mostrar uma/), { key: " " });
    expect(covered()).toHaveLength(2);
    fireEvent.click(button(/Mostrar todas/));
    expect(covered()).toHaveLength(0);
  });
});

describe("revisar em cartões", () => {
  it("continua como antes, e a escolha fica lembrada", () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: /Em cartões/ }));
    fireEvent.click(button(/Começar revisão/));
    expect(screen.queryByText("Núcleo")).toBeNull();
    key(" ");
    expect(screen.getByText("Núcleo")).toBeTruthy();
    expect(screen.getByText("Membrana")).toBeTruthy();
    key("1");
    expect(screen.getByText("Cartão 2 de 2")).toBeTruthy();
    cleanup();
    open();
    expect(screen.getByRole("radio", { name: /Em cartões/ }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });
});

describe("data da prova", () => {
  const inDays = (days: number) => {
    const now = new Date();
    return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  };

  it("guarda um dia possível, recusa um que passou e deixa tirar", async () => {
    open();
    const field = screen.getByLabelText(/Tem prova marcada/);
    fireEvent.change(field, { target: { value: inDays(-3) } });
    expect(screen.getByText("Escolha um dia de hoje em diante.")).toBeTruthy();
    expect(saveExamDate).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: inDays(9) } });
    expect(screen.getByText("Prova em 9 dias")).toBeTruthy();
    await waitFor(() => expect(saveExamDate).toHaveBeenCalledTimes(1));
    fireEvent.click(button(/Tirar a data/));
    expect(screen.getByText("Tem prova marcada?")).toBeTruthy();
    await waitFor(() => expect(vi.mocked(saveExamDate).mock.lastCall?.[2]).toBeNull());
  });

  it("volta atrás se não conseguir guardar", async () => {
    vi.mocked(saveExamDate).mockRejectedValueOnce(new Error("sem internet"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    open();
    fireEvent.change(screen.getByLabelText(/Tem prova marcada/), {
      target: { value: inDays(9) },
    });
    await waitFor(() => expect(screen.getByText("Tem prova marcada?")).toBeTruthy());
  });
});
