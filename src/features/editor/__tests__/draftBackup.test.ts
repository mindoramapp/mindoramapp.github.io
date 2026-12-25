import { beforeEach, describe, expect, it } from "vitest";
import { mapContentKey, type MindMap } from "@/store/maps";
import {
  discardDraft,
  readDraft,
  settleDraft,
  settleUnchanged,
  withNewerDraft,
  writeDraft,
} from "../draftBackup";

const HOUR = 3_600_000;
const map = (version: number, label = "Raiz", updatedAt = 1_000_000): MindMap =>
  ({
    id: "m1",
    ownerId: "u1",
    title: "Mapa",
    nodes: [{ id: "n1", position: { x: 0, y: 0 }, data: { label, isRoot: true } }],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt,
    version,
  }) as unknown as MindMap;

describe("draftBackup", () => {
  beforeEach(() => window.localStorage.clear());

  it("writes and reads a draft per owner and map, with the version it was based on", () => {
    writeDraft(map(3), 3);
    expect(readDraft("u1", "m1")?.baseVersion).toBe(3);
    expect(readDraft("u2", "m1")).toBeNull();
  });

  it("(c1) relógio atrasado: um rascunho não salvo sobre a versão atual é recuperado", () => {
    // The device clock is an hour behind the server's: the draft looks "older" but isn't.
    writeDraft(map(4, "Não chegou ao servidor", 1_000_000 - HOUR), 4);
    const result = withNewerDraft({ ...map(4, "Servidor"), title: "Nome do servidor" });
    expect(result.restored).toBe(true);
    expect(result.conflict).toBeUndefined();
    expect(result.map.title).toBe("Nome do servidor");
    expect(result.map.nodes[0].data.label).toBe("Não chegou ao servidor");
  });

  it("(c2) relógio adiantado: rascunho sobre versão antiga não passa por cima do servidor", () => {
    writeDraft(map(4, "Rascunho velho", 1_000_000 + HOUR), 4);
    const result = withNewerDraft(map(6, "Editado no celular"));
    expect(result.restored).toBe(false);
    expect(result.map.nodes[0].data.label).toBe("Editado no celular");
    // Not dropped: the person decides.
    expect(result.conflict?.nodes[0].data.label).toBe("Rascunho velho");
    expect(readDraft("u1", "m1")).not.toBeNull();
  });

  it("rascunho antigo, sem versão, nunca é apagado sem aviso", () => {
    const legacy = { ...map(1, "Rascunho de antes"), version: undefined };
    window.localStorage.setItem("mindora-draft:u1:m1", JSON.stringify(legacy));
    const result = withNewerDraft(map(2, "Servidor"));
    expect(result.restored).toBe(false);
    expect(result.conflict?.nodes[0].data.label).toBe("Rascunho de antes");
    expect(readDraft("u1", "m1")).not.toBeNull();
  });

  it("drops a draft that holds exactly what the server has", () => {
    writeDraft({ ...map(2), updatedAt: 1 }, 1);
    const result = withNewerDraft(map(2));
    expect(result).toMatchObject({ restored: false });
    expect(result.conflict).toBeUndefined();
    expect(readDraft("u1", "m1")).toBeNull();
  });

  it("after a save, drops the draft if it was saved, or moves this tab's newer edits on top", () => {
    writeDraft(map(1, "Salvo"), 1);
    settleDraft("u1", "m1", mapContentKey(map(1, "Salvo")), 2);
    expect(readDraft("u1", "m1")).toBeNull();

    writeDraft(map(1, "Mais novo"), 1);
    settleDraft("u1", "m1", mapContentKey(map(1, "Salvo")), 2);
    expect(readDraft("u1", "m1")?.baseVersion).toBe(2);
  });

  it("does not move another tab's draft", () => {
    const fromOtherTab = { ...map(1, "Outra aba"), baseVersion: 1, tabId: "outra" };
    window.localStorage.setItem("mindora-draft:u1:m1", JSON.stringify(fromOtherTab));
    settleDraft("u1", "m1", mapContentKey(map(1, "Salvo")), 2);
    expect(readDraft("u1", "m1")?.baseVersion).toBe(1);
    discardDraft("u1", "m1");
    expect(readDraft("u1", "m1")).toBeNull();
  });

  it("a change undone before the autosave does not come back on the next open", () => {
    const server = map(3, "Salvo");
    writeDraft(map(3, "Desfeito"), 3);
    settleUnchanged(server, mapContentKey(server), 3);
    expect(readDraft("u1", "m1")).toBeNull();
    expect(withNewerDraft(server)).toMatchObject({ restored: false, map: server });
  });

  it("back to content still being sent: the draft holds that content until confirmed", () => {
    writeDraft(map(3, "Desfeito"), 3);
    settleUnchanged(map(3, "Enviando"), mapContentKey(map(3, "Salvo")), 3);
    expect(readDraft("u1", "m1")?.nodes[0].data.label).toBe("Enviando");
  });

  it("showing the saved content does not drop another tab's draft", () => {
    const fromOtherTab = { ...map(3, "Outra aba"), baseVersion: 3, tabId: "outra" };
    window.localStorage.setItem("mindora-draft:u1:m1", JSON.stringify(fromOtherTab));
    settleUnchanged(map(3, "Salvo"), mapContentKey(map(3, "Salvo")), 3);
    settleUnchanged(map(3, "Enviando"), mapContentKey(map(3, "Salvo")), 3);
    expect(readDraft("u1", "m1")?.nodes[0].data.label).toBe("Outra aba");
  });

  it("ignores corrupted drafts", () => {
    window.localStorage.setItem("mindora-draft:u1:m1", "{not json");
    expect(readDraft("u1", "m1")).toBeNull();
    window.localStorage.setItem("mindora-draft:u1:m1", JSON.stringify({ id: "m1", ownerId: "u1" }));
    expect(readDraft("u1", "m1")).toBeNull();
  });
});
