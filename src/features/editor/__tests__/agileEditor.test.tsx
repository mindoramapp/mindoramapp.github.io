// Arrow keys, one branch at a time, copying branches and the list, in the real editor.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MindMapEditor } from "@/components/MindMapEditor";
import { useEntitlements } from "@/features/subscriptions";
import * as maps from "@/store/maps";
import { BRANCH_MIME } from "../branchCopy";

vi.mock("@/store/maps", async (original) => ({
  ...(await original<typeof maps>()),
  saveMapContent: vi.fn(async (_map, version: number) => ({ status: "saved", version })),
  updateMapViewport: vi.fn(async () => {}),
}));

const owner = { id: "u1", email: "u1@example.com" };
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const topics = () =>
  [...document.querySelectorAll(".react-flow__node")].map((node) => node.textContent);
const key = (name: string, more: object = {}, target: Element = document.body) =>
  fireEvent.keyDown(target, { key: name, ...more });

/** What the server got last. */
const saved = () => {
  const call = vi.mocked(maps.saveMapContent).mock.lastCall as unknown as [
    unknown,
    unknown,
    Pick<maps.MindMap, "nodes" | "edges">,
  ];
  return JSON.stringify(call);
};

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
  vi.clearAllMocks();
  useEntitlements.setState({ entitlements: null });
});

async function open(list = false) {
  const map = maps.createMapFromOutline(owner, "Tema\n  Causas\n    Uma\n    Outra\n  Efeitos");
  render(
    <MindMapEditor
      map={map}
      mode="graph"
      orientation="horizontal"
      connectMode={false}
      setConnectMode={() => {}}
      organizeSignal={0}
      undoSignal={0}
      redoSignal={0}
      list={list}
    />,
  );
  await wait(500);
  return map;
}
const idOf = (map: maps.MindMap, label: string) =>
  map.nodes.find((node) => node.data.label === label)!.id;
const choose = async (map: maps.MindMap, label: string) => {
  fireEvent.click(document.querySelector(`.react-flow__node[data-id="${idOf(map, label)}"]`)!);
  await wait(50);
};

/** The clipboard of one test. */
function clipboard() {
  const data = new Map<string, string>();
  const clipboardData = {
    items: [],
    files: [],
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? "",
  };
  return {
    data,
    fire: (type: "copy" | "cut" | "paste") => fireEvent[type](document.body, { clipboardData }),
  };
}

describe("no mapa", () => {
  it("F mostra só o ramo, Esc volta, e nada muda no que é salvo", async () => {
    const map = await open();
    await choose(map, "Causas");
    vi.mocked(maps.saveMapContent).mockClear();
    key("f");
    await wait(600);
    expect(topics()).toHaveLength(3);
    expect(screen.getByText(/Só este ramo/)).toBeTruthy();
    // Beside the branch, a new topic would be born out of sight: it goes inside.
    key("Escape");
    await wait(600);
    expect(topics()).toHaveLength(5);
    expect(maps.saveMapContent).not.toHaveBeenCalled();
  });

  it("no ramo em foco, Enter cria dentro dele", async () => {
    const map = await open();
    await choose(map, "Causas");
    key("f");
    await wait(100);
    key("Enter");
    await wait(100);
    expect(topics()).toHaveLength(4);
  });

  it("a ideia central não entra em foco nem é duplicada", async () => {
    const map = await open();
    await choose(map, "Tema");
    key("f");
    key("d", { ctrlKey: true });
    await wait(600);
    expect(topics()).toHaveLength(5);
    expect(screen.queryByText(/Só este ramo/)).toBeNull();
  });

  it("duplica e desfaz de uma vez", async () => {
    const map = await open();
    await choose(map, "Causas");
    key("d", { ctrlKey: true });
    await wait(600);
    expect(topics()).toHaveLength(8);
    key("z", { ctrlKey: true });
    await wait(600);
    expect(topics()).toHaveLength(5);
  });

  it("copia, recorta e cola o ramo; fora do Mindora vai como lista", async () => {
    const map = await open();
    const { data, fire } = clipboard();
    await choose(map, "Causas");
    fire("copy");
    expect(data.get("text/plain")).toBe("Causas\n\tUma\n\tOutra");
    expect(data.get(BRANCH_MIME)).toContain("mindora-map");
    await choose(map, "Efeitos");
    fire("paste");
    await wait(600);
    expect(topics()).toHaveLength(8);
    await choose(map, "Efeitos");
    fire("cut");
    await wait(600);
    expect(topics()).toHaveLength(4);
  });

  it("respeita o limite de tópicos do plano", async () => {
    const map = await open();
    const current = useEntitlements.getState().entitlements;
    useEntitlements.setState({
      entitlements: { ...current, limits: { max_nodes_per_map: 7 } } as never,
    });
    await wait(50);
    await choose(map, "Causas");
    key("d", { ctrlKey: true });
    await wait(600);
    expect(topics()).toHaveLength(5);
  });
});

describe("modo lista", () => {
  const lines = () =>
    [...document.querySelectorAll<HTMLElement>("[data-row]")].map(
      (row) =>
        "-".repeat(Number(row.getAttribute("aria-level")) - 1) +
        (row.querySelector("textarea")?.value ?? row.querySelector("[data-row-text]")!.textContent),
    );
  const field = () => document.querySelector<HTMLTextAreaElement>("[data-row] textarea")!;
  const edit = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));
  const write = (value: string) => fireEvent.change(field(), { target: { value } });

  it("Enter cria a linha seguinte e Tab muda o nível, e o mapa recebe tudo", async () => {
    await open(true);
    expect(lines()).toEqual(["Tema", "-Causas", "--Uma", "--Outra", "-Efeitos"]);
    edit("Uma");
    key("Enter", {}, field());
    await wait(10);
    write("Nova");
    key("Tab", {}, field());
    await wait(10);
    expect(lines()).toEqual(["Tema", "-Causas", "--Uma", "---Nova", "--Outra", "-Efeitos"]);
    expect(document.activeElement).toBe(field());
    key("Tab", { shiftKey: true }, field());
    await wait(10);
    key("ArrowUp", { altKey: true }, field());
    await wait(10);
    expect(lines()).toEqual(["Tema", "-Causas", "--Nova", "--Uma", "--Outra", "-Efeitos"]);
    await wait(2000);
    expect(saved()).toContain("Nova");
  });

  it("linha vazia some ao sair, e Backspace nela volta para a de cima", async () => {
    await open(true);
    edit("Outra");
    key("Enter", {}, field());
    await wait(10);
    expect(lines()).toHaveLength(6);
    fireEvent.blur(field());
    await wait(10);
    expect(lines()).toHaveLength(5);
    edit("Outra");
    write("");
    key("Backspace", {}, field());
    await wait(10);
    expect(lines()).toEqual(["Tema", "-Causas", "--Uma", "-Efeitos"]);
    expect(field().value).toBe("Uma");
  });

  it("Esc desiste do texto; apagar o texto de um ramo não apaga o ramo", async () => {
    await open(true);
    edit("Causas");
    write("Outra coisa");
    key("Escape", {}, field());
    await wait(10);
    expect(lines()[1]).toBe("-Causas");
    expect(document.activeElement?.textContent).toBe("Causas");
    edit("Causas");
    write("  ");
    fireEvent.blur(field());
    await wait(10);
    expect(lines()).toHaveLength(5);
    expect(lines()[1]).toBe("-Causas");
  });

  it("as teclas do mapa não mexem nele por trás da lista", async () => {
    await open(true);
    for (const name of ["Enter", "Tab", "Delete", "f", "ArrowLeft"]) key(name);
    await wait(100);
    expect(lines()).toHaveLength(5);
    expect(document.querySelector("[inert]")).toBeTruthy();
  });

  it("várias linhas coladas viram tópicos", async () => {
    await open(true);
    edit("Efeitos");
    fireEvent.paste(field(), {
      clipboardData: { getData: () => "Curto prazo\nLongo prazo\n  Clima", items: [], files: [] },
    });
    await wait(100);
    expect(lines().slice(-4)).toEqual(["-Efeitos", "--Curto prazo", "--Longo prazo", "---Clima"]);
  });
});

describe("menu do tópico", () => {
  it("soltar o clique que abriu o menu não escolhe nada; copiar e colar funcionam", async () => {
    const map = await open();
    const menuOf = async (label: string) => {
      const node = document.querySelector(`.react-flow__node[data-id="${idOf(map, label)}"]`)!;
      fireEvent.contextMenu(node.firstElementChild!);
      await wait(50);
    };
    const item = (name: RegExp) => screen.queryByRole("menuitem", { name });
    await menuOf("Causas");
    fireEvent.pointerUp(item(/Criar filho/)!, { button: 2 });
    await wait(50);
    expect(topics()).toHaveLength(5);
    fireEvent.click(item(/Copiar ramo/)!);
    await wait(50);
    await menuOf("Efeitos");
    fireEvent.click(item(/Colar ramo aqui/)!);
    await wait(600);
    expect(topics()).toHaveLength(8);
  });
});
