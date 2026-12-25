// Autosave with versions: two tabs, lost answers and metadata changes made elsewhere.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "@/store/__tests__/fakeSupabase";

const fake = vi.hoisted(() => ({ current: null as null | ReturnType<typeof createFakeSupabase> }));
vi.mock("@/lib/supabase", () => ({
  get supabase() {
    return fake.current!.client;
  },
}));

import {
  createBlankMap,
  getMap,
  saveMapContent,
  updateMapFields,
  upsertMap,
  type MindMap,
} from "@/store/maps";
import { createMapSaver, type SaveConflict, type SaverStatus } from "../mapSaver";

const owner = { id: "u1", email: "u1@example.com" };
const content = (map: MindMap, label: string) => ({
  nodes: map.nodes.map((node) => ({ ...node, data: { ...node.data, label } })),
  edges: map.edges,
});

/** An editor tab: the map as it opened it, plus a saver talking to the (fake) server. */
function openTab(map: MindMap) {
  const statuses: SaverStatus[] = [];
  const conflicts: SaveConflict[] = [];
  const remote: MindMap[] = [];
  const saver = createMapSaver(
    { version: map.version!, content: map },
    {
      save: (expected, next) => saveMapContent(map, expected, next),
      fetchLatest: () => getMap(map.id, owner),
    },
    {
      onStatus: (status) => statuses.push(status),
      onConflict: (conflict) => conflicts.push(conflict),
      onRemoteUpdate: (latest) => remote.push(latest),
    },
  );
  return { saver, statuses, conflicts, remote };
}

const rpcCalls = () => fake.current!.calls.filter((call) => call.table === "rpc").length;
const onServer = async (id: string) => (await getMap(id, owner))!;

async function newMap() {
  const created = createBlankMap(owner, "Mapa");
  await upsertMap(created);
  return (await getMap(created.id, owner))!;
}

describe("autosave com versão", () => {
  beforeEach(() => {
    fake.current = createFakeSupabase();
    localStorage.clear();
  });

  it("(b) aba antiga salvando depois da nova não apaga a edição e avisa do conflito", async () => {
    const map = await newMap();
    const old = openTab(map);
    const recent = openTab(map);

    recent.saver.change(content(map, "Aba nova"));
    await recent.saver.flush();
    old.saver.change(content(map, "Aba velha"));
    await old.saver.flush();

    expect((await onServer(map.id)).nodes[0].data.label).toBe("Aba nova");
    expect(old.conflicts).toHaveLength(1);
    expect(old.conflicts[0].latest?.nodes[0].data.label).toBe("Aba nova");
    expect(old.statuses.at(-1)).toBe("conflict");
    // Blocked until the person decides: later edits don't reach the server either.
    old.saver.change(content(map, "Aba velha 2"));
    await old.saver.flush();
    expect((await onServer(map.id)).nodes[0].data.label).toBe("Aba nova");
  });

  it("abrir o mapa sem editar não grava nada", async () => {
    const map = await newMap();
    const tab = openTab(map);
    const before = rpcCalls();
    // React Flow marks selection and measures nodes; that is not an edit.
    const onScreen = {
      nodes: map.nodes.map((node) => ({ ...node, selected: true, width: 120, height: 40 })),
      edges: map.edges,
    };
    expect(tab.saver.change(onScreen)).toBe(false);
    await tab.saver.flush();
    expect(rpcCalls()).toBe(before);
    expect(tab.statuses.at(-1)).toBe("saved");
  });

  it("favoritar, renomear ou mover em outro lugar não vira conflito nem desfaz o nome", async () => {
    const map = await newMap();
    const tab = openTab(map);
    await updateMapFields(map, { title: "Nome do painel", isFavorite: true, folderId: "p1" });

    tab.saver.change(content(map, "Editado no editor"));
    await tab.saver.flush();

    const server = await onServer(map.id);
    expect(tab.conflicts).toHaveLength(0);
    expect(server.nodes[0].data.label).toBe("Editado no editor");
    expect(server).toMatchObject({ title: "Nome do painel", isFavorite: true, folderId: "p1" });
    expect(tab.remote.at(-1)?.title).toBe("Nome do painel");
    expect(tab.statuses.at(-1)).toBe("saved");
  });

  it("resposta perdida depois de o servidor gravar: a nova tentativa não vira conflito", async () => {
    const map = await newMap();
    const tab = openTab(map);

    fake.current!.loseResponses(1);
    tab.saver.change(content(map, "Gravado, resposta perdida"));
    await tab.saver.flush();
    expect(tab.statuses.at(-1)).toBe("local");

    await tab.saver.flush();
    expect(tab.conflicts).toHaveLength(0);
    expect(tab.statuses.at(-1)).toBe("saved");

    tab.saver.change(content(map, "Depois"));
    await tab.saver.flush();
    expect(tab.conflicts).toHaveLength(0);
    expect((await onServer(map.id)).nodes[0].data.label).toBe("Depois");
  });

  it("resposta perdida seguida de nova edição: salva a nova, sem conflito com a própria aba", async () => {
    const map = await newMap();
    const tab = openTab(map);

    fake.current!.loseSaves(1);
    tab.saver.change(content(map, "B"));
    await tab.saver.flush(); // written as v2, answer lost
    tab.saver.change(content(map, "C"));
    await tab.saver.flush();

    expect(tab.conflicts).toHaveLength(0);
    expect((await onServer(map.id)).nodes[0].data.label).toBe("C");
    expect(tab.statuses.at(-1)).toBe("saved");
  });

  it("duas respostas perdidas seguidas (B e C) e depois D: salva D, sem conflito", async () => {
    const map = await newMap();
    const tab = openTab(map);

    fake.current!.loseSaves(1);
    tab.saver.change(content(map, "B"));
    await tab.saver.flush();
    fake.current!.loseSaves(1);
    tab.saver.change(content(map, "C"));
    await tab.saver.flush();
    expect((await onServer(map.id)).nodes[0].data.label).toBe("C");
    expect(tab.statuses.at(-1)).toBe("local");

    tab.saver.change(content(map, "D"));
    await tab.saver.flush();
    expect(tab.conflicts).toHaveLength(0);
    expect((await onServer(map.id)).nodes[0].data.label).toBe("D");
  });

  it("resposta perdida e depois edição real em outra aba: o conflito continua aparecendo", async () => {
    const map = await newMap();
    const tab = openTab(map);

    fake.current!.loseSaves(1);
    tab.saver.change(content(map, "B"));
    await tab.saver.flush(); // v2 = B, answer lost
    await saveMapContent(map, 2, content(map, "Outra aba")); // v3
    tab.saver.change(content(map, "C"));
    await tab.saver.flush();

    expect(tab.conflicts).toHaveLength(1);
    expect(tab.conflicts[0].latest?.nodes[0].data.label).toBe("Outra aba");
    expect((await onServer(map.id)).nodes[0].data.label).toBe("Outra aba");
  });

  it("resposta perdida e depois desfazer: volta a gravar o conteúdo anterior, sem Salvo falso", async () => {
    const map = await newMap();
    const tab = openTab(map);

    fake.current!.loseSaves(1);
    tab.saver.change(content(map, "B"));
    await tab.saver.flush(); // the server has B, the tab never heard back
    expect(tab.saver.change(content(map, "Mapa"))).toBe(true); // undo back to A
    await tab.saver.flush();

    expect(tab.conflicts).toHaveLength(0);
    expect((await onServer(map.id)).nodes[0].data.label).toBe("Mapa");
    expect(tab.statuses.at(-1)).toBe("saved");
  });

  it("envio que nunca chegou e depois desfazer: confirma o conteúdo anterior sem conflito", async () => {
    const map = await newMap();
    const tab = openTab(map);

    vi.spyOn(fake.current!.client, "rpc").mockRejectedValueOnce(new TypeError("Failed to fetch"));
    tab.saver.change(content(map, "B"));
    await tab.saver.flush(); // B never reached the server
    expect(tab.saver.change(content(map, "Mapa"))).toBe(true);
    await tab.saver.flush();

    const server = await onServer(map.id);
    expect(tab.conflicts).toHaveLength(0);
    expect(server.nodes[0].data.label).toBe("Mapa");
    expect(server.version).toBe(1); // same content: nothing new written
    expect(tab.statuses.at(-1)).toBe("saved");
  });

  it("uma gravação por vez: mudanças durante o envio não criam conflito com a própria aba", async () => {
    const map = await newMap();
    const tab = openTab(map);

    tab.saver.change(content(map, "1"));
    const first = tab.saver.flush();
    tab.saver.change(content(map, "2"));
    const second = tab.saver.flush(); // still sending "1": waits its turn
    tab.saver.change(content(map, "3"));
    await Promise.all([first, second]);

    expect(tab.conflicts).toHaveLength(0);
    expect((await onServer(map.id)).nodes[0].data.label).toBe("3");
    expect(rpcCalls()).toBe(2);
  });

  it("falha de rede mantém a alteração para a próxima tentativa", async () => {
    const map = await newMap();
    const tab = openTab(map);
    // The request never reaches the server.
    vi.spyOn(fake.current!.client, "rpc").mockRejectedValueOnce(new TypeError("Failed to fetch"));

    tab.saver.change(content(map, "Offline"));
    await tab.saver.flush();
    expect(tab.statuses.at(-1)).toBe("local");
    expect((await onServer(map.id)).nodes[0].data.label).toBe("Mapa");

    await tab.saver.flush();
    expect((await onServer(map.id)).nodes[0].data.label).toBe("Offline");
  });

  it("mapa excluído em outro lugar vira conflito sem versão do servidor", async () => {
    const map = await newMap();
    const tab = openTab(map);
    fake.current!.rows.delete(map.id);
    tab.saver.change(content(map, "Órfão"));
    await tab.saver.flush();
    expect(tab.conflicts).toEqual([{ latest: null }]);
  });

  describe("reorganização automática da Árvore (outra letra ou aparelho)", () => {
    const moved = (map: MindMap, label?: string) => {
      const base = label ? content(map, label) : map;
      return {
        nodes: base.nodes.map((node) => ({ ...node, position: { x: 77, y: 33 } })),
        edges: base.edges,
      };
    };

    it("só abrir o mapa não salva nem sobe a versão", async () => {
      const map = await newMap();
      const { saver, statuses } = openTab(map);
      const before = rpcCalls();
      expect(saver.adopt(map, moved(map))).toBe(true);
      expect(saver.change(moved(map))).toBe(false);
      await saver.flush();
      expect(rpcCalls()).toBe(before);
      expect(statuses.at(-1)).toBe("saved");
      expect((await onServer(map.id)).version).toBe(map.version);
    });

    it("a edição seguinte é salva e leva as posições novas junto", async () => {
      const map = await newMap();
      const { saver } = openTab(map);
      saver.adopt(map, moved(map));
      expect(saver.change(moved(map, "Editado"))).toBe(true);
      await saver.flush();
      const saved = await onServer(map.id);
      expect(saved.nodes[0].data.label).toBe("Editado");
      expect(saved.nodes[0].position).toEqual({ x: 77, y: 33 });
      // Undoing that edit is a change again, not "already saved".
      expect(saver.change(moved(map))).toBe(true);
      await saver.flush();
      expect((await onServer(map.id)).nodes[0].data.label).toBe(map.nodes[0].data.label);
    });

    it("nunca esconde uma edição feita no mesmo instante", async () => {
      const map = await newMap();
      const { saver } = openTab(map);
      // Edit not seen by the saver yet, then edit waiting to be sent.
      expect(saver.adopt(content(map, "Editado"), moved(map, "Editado"))).toBe(false);
      saver.change(content(map, "Editado"));
      expect(saver.adopt(content(map, "Editado"), moved(map, "Editado"))).toBe(false);
      expect(saver.change(moved(map, "Editado"))).toBe(true);
      const sending = saver.flush();
      expect(saver.adopt(moved(map, "Editado"), moved(map))).toBe(false);
      await sending;
      expect((await onServer(map.id)).nodes[0].data.label).toBe("Editado");
    });

    it("quem só abre não derruba a edição pendente de outra aba", async () => {
      const map = await newMap();
      const editing = openTab(map);
      const viewing = openTab(map);
      editing.saver.change(content(map, "Editado"));
      viewing.saver.adopt(map, moved(map));
      viewing.saver.change(moved(map));
      await viewing.saver.flush();
      await editing.saver.flush();
      expect(editing.conflicts).toHaveLength(0);
      expect((await onServer(map.id)).nodes[0].data.label).toBe("Editado");
    });
  });
});
