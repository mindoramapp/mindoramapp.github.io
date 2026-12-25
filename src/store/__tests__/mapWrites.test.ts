// Writes to a map that already exists must never send back an old copy of its content.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./fakeSupabase";

const fake = vi.hoisted(() => ({
  current: null as null | ReturnType<typeof createFakeSupabase>,
  offline: false,
}));
vi.mock("@/lib/supabase", () => ({
  get supabase() {
    return fake.offline ? null : fake.current!.client;
  },
}));

import {
  createBlankMap,
  getMap,
  saveMapContent,
  updateMapFields,
  updateMapViewport,
  upsertMap,
  type MindMap,
} from "@/store/maps";

const owner = { id: "u1", email: "u1@example.com" };
const relabel = (map: MindMap, label: string) =>
  map.nodes.map((node) => ({ ...node, data: { ...node.data, label } }));

async function mapEditedElsewhere() {
  const created = createBlankMap(owner, "Mapa");
  await upsertMap(created);
  const dashboardCopy = (await getMap(created.id, owner))!;
  // Another tab saves new content after the dashboard loaded its list.
  const other = await saveMapContent(dashboardCopy, dashboardCopy.version!, {
    nodes: relabel(dashboardCopy, "Editado na outra aba"),
    edges: dashboardCopy.edges,
  });
  expect(other.status).toBe("saved");
  return dashboardCopy;
}

const labelOnServer = async (id: string) => (await getMap(id, owner))!.nodes[0].data.label;

describe("painel com mapa antigo em memória (a)", () => {
  beforeEach(() => {
    fake.current = createFakeSupabase();
    fake.offline = false;
    localStorage.clear();
  });

  it("favoritar não desfaz a edição feita em outra aba", async () => {
    const stale = await mapEditedElsewhere();
    await updateMapFields(stale, { isFavorite: true });
    const server = (await getMap(stale.id, owner))!;
    expect(server.isFavorite).toBe(true);
    expect(server.nodes[0].data.label).toBe("Editado na outra aba");
  });

  it("renomear e mover gravam só o nome e a pasta", async () => {
    const stale = await mapEditedElsewhere();
    await updateMapFields(stale, { title: "Novo nome" });
    await updateMapFields(stale, { folderId: "pasta-1" });
    const server = (await getMap(stale.id, owner))!;
    expect(server.title).toBe("Novo nome");
    expect(server.folderId).toBe("pasta-1");
    expect(server.nodes[0].data.label).toBe("Editado na outra aba");

    const updates = fake.current!.calls.filter((call) => call.op === "update");
    expect(updates.map((call) => Object.keys(call.payload as object))).toEqual([
      ["title"],
      ["folder_id"],
    ]);
  });

  it("no modo local (sem Supabase) também preserva o conteúdo", async () => {
    fake.offline = true;
    const created = createBlankMap(owner, "Local");
    await upsertMap(created);
    const stale = (await getMap(created.id, owner))!;
    await saveMapContent(stale, 1, { nodes: relabel(stale, "Editado"), edges: stale.edges });
    await updateMapFields(stale, { isFavorite: true, title: "Renomeado" });
    const stored = (await getMap(created.id, owner))!;
    expect(stored).toMatchObject({ isFavorite: true, title: "Renomeado" });
    expect(stored.nodes[0].data.label).toBe("Editado");
  });
});

describe("saveMapContent e posição da tela", () => {
  beforeEach(() => {
    fake.current = createFakeSupabase();
    fake.offline = false;
    localStorage.clear();
  });

  it("recusa gravar sobre uma versão mais nova e nunca envia o título", async () => {
    const created = createBlankMap(owner, "Mapa");
    await upsertMap(created);
    const tab = (await getMap(created.id, owner))!;
    await updateMapFields(tab, { title: "Renomeado no painel" });

    const stale = await saveMapContent(tab, tab.version!, {
      nodes: relabel(tab, "Aba"),
      edges: tab.edges,
    });
    expect(stale).toEqual({ status: "stale", version: 2 });
    expect(await labelOnServer(tab.id)).toBe("Mapa");

    const saved = await saveMapContent(tab, 2, { nodes: relabel(tab, "Aba"), edges: tab.edges });
    expect(saved).toEqual({ status: "saved", version: 3 });
    const server = (await getMap(tab.id, owner))!;
    expect(server.title).toBe("Renomeado no painel");
    expect(server.nodes[0].data.label).toBe("Aba");
    const rpc = fake.current!.calls.find((call) => call.table === "rpc");
    expect((rpc!.payload as { p_title: unknown }).p_title).toBeNull();
  });

  it("informa quando o mapa foi excluído", async () => {
    const created = createBlankMap(owner, "Mapa");
    expect(await saveMapContent(created, 1, created)).toEqual({ status: "missing" });
  });

  it("a posição da tela grava só a coluna viewport, sem subir a versão", async () => {
    const created = createBlankMap(owner, "Mapa");
    await upsertMap(created);
    const stale = (await getMap(created.id, owner))!;
    await saveMapContent(stale, 1, { nodes: relabel(stale, "Novo"), edges: stale.edges });
    await updateMapViewport(stale, { x: 10, y: 20, zoom: 2 });
    const server = (await getMap(stale.id, owner))!;
    expect(server.viewport).toEqual({ x: 10, y: 20, zoom: 2 });
    expect(server.version).toBe(2);
    expect(server.nodes[0].data.label).toBe("Novo");
  });
});
