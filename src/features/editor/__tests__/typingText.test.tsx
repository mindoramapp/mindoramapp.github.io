// Text typed in a balloon and not confirmed yet must survive a reload.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MindMapEditor } from "@/components/MindMapEditor";
import { requestNodeEdit } from "@/components/nodeEditing";
import * as maps from "@/store/maps";
import { readDraft, withNewerDraft } from "../draftBackup";

vi.mock("@/store/maps", async (original) => ({
  ...(await original<typeof maps>()),
  saveMapContent: vi.fn(async (_map, version: number) => ({
    status: "saved",
    version: version + 1,
  })),
  updateMapViewport: vi.fn(async () => {}),
}));

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
let map: maps.MindMap;
let view: ReturnType<typeof render>;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.mocked(maps.saveMapContent).mockClear();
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
  map = maps.createMapFromOutline({ id: "u1", email: "u1@example.com" }, "Tema\n  Causas");
  view = render(
    <MindMapEditor
      map={map}
      mode="graph"
      orientation="horizontal"
      connectMode={false}
      setConnectMode={() => {}}
      organizeSignal={0}
      undoSignal={0}
      redoSignal={0}
    />,
  );
  await wait(1000);
  vi.mocked(maps.saveMapContent).mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const topic = () => map.nodes.find((node) => node.data.label === "Causas")!.id;
const labelIn = (from: maps.MindMap | null) =>
  from?.nodes.find((node) => node.id === topic())?.data.label;
async function type(text: string) {
  if (!document.querySelector(".mm-node-field")) act(() => requestNodeEdit(topic()));
  await wait(50);
  const field = document.querySelector<HTMLTextAreaElement>(".mm-node-field")!;
  fireEvent.change(field, { target: { value: text } });
  return field;
}

describe("texto ainda sendo digitado", () => {
  it("fica no aparelho após uma pausa e volta ao reabrir, sem ir ao servidor antes da hora", async () => {
    await type("Causas da guerra");
    await wait(400);
    expect(maps.saveMapContent).not.toHaveBeenCalled();
    const reopened = withNewerDraft(map);
    expect(reopened.restored).toBe(true);
    expect(labelIn(reopened.map)).toBe("Causas da guerra");
  });

  it("recarregar logo após a última tecla também guarda", async () => {
    await type("Causas da g");
    fireEvent(window, new Event("pagehide"));
    expect(labelIn(readDraft("u1", map.id))).toBe("Causas da g");
  });

  it("sair do editor digitando guarda", async () => {
    await type("Causas da gu");
    view.unmount();
    expect(labelIn(readDraft("u1", map.id))).toBe("Causas da gu");
  });

  it("Esc desiste: nada fica guardado", async () => {
    const field = await type("Outra coisa");
    await wait(400);
    fireEvent.keyDown(field, { key: "Escape" });
    await wait(1000);
    expect(readDraft("u1", map.id)).toBeNull();
    expect(maps.saveMapContent).not.toHaveBeenCalled();
  });

  it("voltar ao texto original ou deixar vazio não cria alteração", async () => {
    await type("Causas da guerra");
    await wait(400);
    for (const text of ["Causas", "  "]) {
      await type(text);
      await wait(400);
      expect(readDraft("u1", map.id)).toBeNull();
    }
  });

  it("um salvamento que termina no meio da digitação não apaga o que está sendo digitado", async () => {
    await type("Causas da guerra");
    const other = map.nodes.find((node) => node.id !== topic())!.id;
    act(() => {
      window.dispatchEvent(
        new CustomEvent("mm-node-update", { detail: { id: other, patch: { note: "nota" } } }),
      );
    });
    await wait(1500);
    expect(maps.saveMapContent).toHaveBeenCalledTimes(1);
    const draft = readDraft("u1", map.id);
    expect(labelIn(draft)).toBe("Causas da guerra");
    expect(draft?.baseVersion).toBe((map.version ?? 1) + 1);
  });

  it("confirmar com Enter salva no servidor e limpa a cópia", async () => {
    const field = await type("Causas da guerra");
    fireEvent.keyDown(field, { key: "Enter" });
    await wait(1500);
    const [, , content] = vi.mocked(maps.saveMapContent).mock.lastCall!;
    expect(content.nodes.find((node) => node.id === topic())?.data.label).toBe("Causas da guerra");
    expect(readDraft("u1", map.id)).toBeNull();
  });
});
