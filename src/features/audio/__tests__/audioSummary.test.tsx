// Listening to a map must never change it: no save, no draft, no undo step, no topic created by a
// key pressed on the player. Runs the real editor with a fake speech engine.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MindMapEditor } from "@/components/MindMapEditor";
import * as maps from "@/store/maps";
import { createFakeSpeech, voiceOf } from "./fakeSpeech";

vi.mock("@/store/maps", async (original) => {
  const actual = await original<typeof maps>();
  return {
    ...actual,
    saveMapContent: vi.fn(async (_map, version: number) => ({
      status: "saved" as const,
      version: version + 1,
    })),
    updateMapViewport: vi.fn(async () => {}),
  };
});

const owner = { id: "u1", email: "u1@example.com" };
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const drafts = () => Object.keys(localStorage).filter((key) => key.startsWith("mindora-draft"));
const player = () => screen.getByRole("region", { name: "Resumo em áudio" });
const button = (name: string) => within(player()).getByRole("button", { name });
const topics = () => document.querySelectorAll(".react-flow__node").length;

let speech: ReturnType<typeof createFakeSpeech>;
const onHistoryChange = vi.fn();
const onClose = vi.fn();

function openEditor(voices?: SpeechSynthesisVoice[], mode: "graph" | "tree" = "graph") {
  speech = createFakeSpeech(voices);
  vi.stubGlobal("speechSynthesis", speech.synth);
  vi.stubGlobal("SpeechSynthesisUtterance", speech.Utterance);
  const map = maps.createMapFromOutline(owner, "Tema\n  Causas\n    Uma\n    Outra\n  Efeitos");
  const editor = (listening: boolean) => (
    <MindMapEditor
      map={map}
      mode={mode}
      orientation="horizontal"
      connectMode={false}
      setConnectMode={() => {}}
      organizeSignal={0}
      undoSignal={0}
      redoSignal={0}
      onHistoryChange={onHistoryChange}
      listening={listening}
      onStopListening={onClose}
    />
  );
  const view = render(editor(false));
  return { map, listen: (on = true) => view.rerender(editor(on)), unmount: view.unmount };
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function expectUntouched(before: number) {
  expect(maps.saveMapContent).not.toHaveBeenCalled();
  expect(maps.updateMapViewport).not.toHaveBeenCalled();
  expect(drafts()).toEqual([]);
  expect(onHistoryChange.mock.calls.every(([history]) => !history.canUndo)).toBe(true);
  expect(topics()).toBe(before);
}

describe("ouvir o resumo no editor", () => {
  it.each(["graph", "tree"] as const)(
    "do começo ao fim não altera nem salva (%s)",
    async (mode) => {
      const { listen } = openEditor(undefined, mode);
      await wait(2000);
      vi.mocked(maps.updateMapViewport).mockClear();
      const before = topics();
      expect(before).toBe(5);
      listen();
      expect(speech.spoken).toHaveLength(0);
      expect(document.activeElement).toBe(button("Ouvir resumo"));

      fireEvent.click(button("Ouvir resumo"));
      expect(speech.texts()).toEqual(["Tema. O mapa tem 2 ramos: Causas e Efeitos."]);
      act(() => speech.end());
      fireEvent.click(button("Pausar"));
      await wait(1000);
      fireEvent.click(button("Continuar"));
      expect(speech.last().text).toBe("Causas: Uma e Outra.");
      act(() => speech.end());
      expect(within(player()).getByText("Fim do resumo.")).toBeTruthy();
      fireEvent.click(button("Ouvir resumo"));
      fireEvent.click(button("Parar"));
      await wait(5000);
      expectUntouched(before);
    },
  );

  it("teclas nos botões do tocador não criam nem apagam balões", async () => {
    const { listen } = openEditor();
    await wait(2000);
    vi.mocked(maps.updateMapViewport).mockClear();
    const before = topics();
    listen();
    for (const key of ["Enter", "Tab", "Delete", "Backspace", "+", "-", "F2", " "])
      fireEvent.keyDown(button("Ouvir resumo"), { key });
    await wait(5000);
    expectUntouched(before);

    fireEvent.keyDown(button("Ouvir resumo"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("o foco fica no tocador ao parar, chegar ao fim e recomeçar", async () => {
    const { map, listen } = openEditor();
    await wait(2000);
    const before = topics();
    listen();
    const press = (name: string) => {
      button(name).focus();
      fireEvent.click(button(name));
    };
    const staysInPlayer = async () => {
      expect(player().contains(document.activeElement)).toBe(true);
      expect((document.activeElement as HTMLButtonElement).disabled).toBe(false);
      for (const key of ["Enter", "Tab"]) fireEvent.keyDown(document.activeElement!, { key });
      await wait(1000);
      expect(topics()).toBe(before);
    };

    press("Ouvir resumo");
    press("Parar");
    await staysInPlayer();
    expect(button("Parar").getAttribute("aria-disabled")).toBe("true");

    press("Ouvir resumo");
    await wait(200);
    press("Próxima frase");
    await wait(200);
    await staysInPlayer();
    act(() => speech.end());
    expect(within(player()).getByText("Fim do resumo.")).toBeTruthy();
    await staysInPlayer();

    press("Ouvir resumo");
    act(() => {
      window.dispatchEvent(
        new CustomEvent("mm-node-update", {
          detail: { id: map.nodes[0].id, patch: { label: "Outro" } },
        }),
      );
    });
    await wait(1000);
    press("O mapa mudou. Recomeçar");
    await wait(500);
    expect(document.activeElement).toBe(button("Pausar"));
    await staysInPlayer();
  });

  it("controle: o mesmo Enter no mapa cria balão, e editar um texto salva", async () => {
    const { map } = openEditor();
    await wait(2000);
    const before = topics();
    fireEvent.keyDown(document.body, { key: "Enter" });
    await wait(50);
    expect(topics()).toBe(before + 1);
    await wait(2000);
    vi.mocked(maps.saveMapContent).mockClear();
    act(() => {
      window.dispatchEvent(
        new CustomEvent("mm-node-update", {
          detail: { id: map.nodes[1].id, patch: { label: "Novo texto" } },
        }),
      );
    });
    await wait(2000);
    expect(maps.saveMapContent).toHaveBeenCalledTimes(1);
  });

  it("editar durante a fala mantém o texto e oferece recomeçar", async () => {
    const { map, listen } = openEditor();
    await wait(2000);
    listen();
    fireEvent.click(button("Ouvir resumo"));
    act(() => {
      window.dispatchEvent(
        new CustomEvent("mm-node-update", {
          detail: { id: map.nodes[0].id, patch: { label: "Outro tema" } },
        }),
      );
    });
    await wait(1000);
    expect(within(player()).getByText(/^Tema\./)).toBeTruthy();
    fireEvent.click(button("O mapa mudou. Recomeçar"));
    await wait(500);
    expect(speech.last().text).toMatch(/^Outro tema\./);
  });

  it("aba oculta pausa e não volta sozinha; sair do editor silencia", async () => {
    const { listen, unmount } = openEditor();
    listen();
    fireEvent.click(button("Ouvir resumo"));
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    visibility.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));
    await wait(1000);
    expect(button("Continuar")).toBeTruthy();
    fireEvent.click(button("Continuar"));
    const cancels = speech.calls.filter((call) => call === "cancel").length;
    unmount();
    expect(speech.calls.filter((call) => call === "cancel").length).toBe(cancels + 1);
    expect(speech.listening()).toBe(false);
    visibility.mockRestore();
  });

  it("sem voz do aparelho, mostra o texto inteiro e não fala", async () => {
    const { listen } = openEditor([voiceOf("pt-BR", false)]);
    listen();
    await wait(3000);
    expect(within(player()).getByText(/não oferece uma voz em português/)).toBeTruthy();
    expect(within(player()).getByText("Causas: Uma e Outra.")).toBeTruthy();
    expect(within(player()).queryByRole("button", { name: "Ouvir resumo" })).toBeNull();
    expect(speech.spoken).toHaveLength(0);
    // Focus stays in the player, away from the map's shortcuts.
    expect(document.activeElement).toBe(button("Fechar resumo em áudio"));
  });

  it("escolhe mulher ou homem; o que o aparelho não tem fica desligado", async () => {
    const maria = voiceOf("pt-BR", true, "Microsoft Maria");
    const { listen } = openEditor([maria]);
    await wait(2000);
    const before = topics();
    listen();
    expect(button("Homem").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button("Homem"));
    expect(button("Homem").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button("Mulher"));
    expect(button("Mulher").getAttribute("aria-pressed")).toBe("true");
    expect(within(player()).queryByRole("checkbox")).toBeNull();
    fireEvent.click(button("Ouvir resumo"));
    expect(speech.last().voice).toBe(maria);
    expect(topics()).toBe(before);
  });

  it("a voz online só fala depois de ligada, com o aviso do envio do texto", async () => {
    const google = voiceOf("pt-BR", false, "Google português do Brasil");
    const { listen } = openEditor([google]);
    listen();
    await wait(3000);
    expect(within(player()).getByText(/envia o texto do resumo/)).toBeTruthy();
    fireEvent.click(within(player()).getByRole("checkbox"));
    expect(within(player()).getByText(/é enviado ao serviço de voz/)).toBeTruthy();
    expect(speech.spoken).toHaveLength(0);
    fireEvent.click(button("Ouvir resumo"));
    expect(speech.last().voice).toBe(google);
  });
});
