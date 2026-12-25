// Local safety net for the editor's autosave: every change is written to this device first, and
// the copy is dropped once the server confirms the save. If the tab closes, the network drops or
// the save fails, the next open of the map picks up the local copy.
//
// Drafts are matched to the server by version, never by clock: the device's clock may be wrong,
// and the server stamps its own time. A draft records the server version its edits were made on
// top of (`baseVersion`). On open, a draft on top of the version the server still has is simply
// restored; a draft on top of an older version (the map changed elsewhere since), or a draft from
// an older app without a version, is never applied or dropped silently: it comes back as a
// conflict for the person to decide.
import { mapContentKey, type MindMap } from "@/store/maps";

const PREFIX = "mindora-draft:";
const draftKey = (ownerId: string, mapId: string) => `${PREFIX}${ownerId}:${mapId}`;

/** This tab; a tab only moves its own drafts to a newer version. */
const TAB_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : String(Math.random());

export interface MapDraft extends MindMap {
  /** Server version the edits were made on top of; absent in drafts from older app versions. */
  baseVersion?: number;
  /** Tab that wrote the draft. */
  tabId?: string;
}

/** Version of a map as the editor sees it; maps saved only on this device start at 1. */
export const versionOf = (map: Pick<MindMap, "version">) => map.version ?? 1;

export function writeDraft(map: MindMap, baseVersion: number) {
  try {
    const draft: MapDraft = { ...map, baseVersion, tabId: TAB_ID };
    window.localStorage.setItem(draftKey(map.ownerId, map.id), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the server save still runs, we just lose the backup.
  }
}

export function readDraft(ownerId: string, mapId: string): MapDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(ownerId, mapId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as MapDraft;
    if (
      draft?.id !== mapId ||
      draft.ownerId !== ownerId ||
      !Array.isArray(draft.nodes) ||
      !Array.isArray(draft.edges)
    )
      return null;
    return draft;
  } catch {
    return null;
  }
}

/** Drops the draft. Only for when its content is safe elsewhere or the person chose to drop it. */
export function discardDraft(ownerId: string, mapId: string) {
  try {
    window.localStorage.removeItem(draftKey(ownerId, mapId));
  } catch {
    // Nothing to do.
  }
}

/**
 * After a save reached the server: drops the draft when it holds exactly what was saved. When it
 * holds newer edits from this tab, they now sit on top of the new version.
 */
export function settleDraft(ownerId: string, mapId: string, savedKey: string, version: number) {
  const draft = readDraft(ownerId, mapId);
  if (!draft) return;
  if (mapContentKey(draft) === savedKey) {
    discardDraft(ownerId, mapId);
    return;
  }
  if (draft.tabId !== TAB_ID) return;
  try {
    window.localStorage.setItem(
      draftKey(ownerId, mapId),
      JSON.stringify({ ...draft, baseVersion: version }),
    );
  } catch {
    // Keeps the old base; the next open asks instead of restoring.
  }
}

/**
 * The editor is showing content that needs no new save. If the server already holds it (a change
 * undone before the autosave), this tab's draft is of something the person gave up: without this
 * it would come back on the next open. If it is still on its way, the draft becomes that content.
 * Another tab's draft is left alone.
 */
export function settleUnchanged(map: MindMap, savedKey: string, version: number) {
  const draft = readDraft(map.ownerId, map.id);
  if (!draft) return;
  const key = mapContentKey(map);
  if (key === savedKey && (draft.tabId === TAB_ID || mapContentKey(draft) === key))
    discardDraft(map.ownerId, map.id);
  else if (key !== savedKey && draft.tabId === TAB_ID) writeDraft(map, version);
}

export interface DraftCheck {
  /** The map to open (the server copy, or it with the draft's content restored). */
  map: MindMap;
  /** The draft's content was restored on top of the server copy. */
  restored: boolean;
  /** A draft that can't be applied safely; kept on the device until the person decides. */
  conflict?: MapDraft;
}

/** The map to open, given the server copy and whatever draft this device holds. */
export function withNewerDraft(map: MindMap): DraftCheck {
  const draft = readDraft(map.ownerId, map.id);
  if (!draft) return { map, restored: false };
  if (mapContentKey(draft) === mapContentKey(map)) {
    discardDraft(map.ownerId, map.id);
    return { map, restored: false };
  }
  if (typeof draft.baseVersion === "number" && draft.baseVersion === versionOf(map)) {
    // Only the content comes from the draft; the name, folder and plan-related fields stay as the
    // server has them in case they were changed elsewhere.
    return {
      map: {
        ...map,
        nodes: draft.nodes,
        edges: draft.edges,
        viewport: draft.viewport ?? map.viewport,
      },
      restored: true,
    };
  }
  return { map, restored: false, conflict: draft };
}
