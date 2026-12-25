// The editor's server autosave, one save at a time and always based on a known server version.
//
// Every content save says which version it was made on (save_map). If the server has moved on:
//   - and it already holds exactly this content (an earlier answer was lost on the way back), the
//     save counts as done;
//   - and only the name, folder or favorite changed elsewhere (those bump the version too), the
//     content is saved again on top of the new version, keeping that change;
//   - otherwise the content really changed elsewhere: saving stops and the conflict is reported.
//     Neither side is dropped; the person chooses.
// Saves never overlap, so a tab can't conflict with its own earlier save.
import type { Edge, Node } from "reactflow";
import {
  mapContentKey,
  type ContentSaveResult,
  type MindMap,
  type MindNodeData,
} from "@/store/maps";

export interface MapContent {
  nodes: Node<MindNodeData>[];
  edges: Edge[];
}

export type SaverStatus = "saving" | "saved" | "local" | "conflict";

export interface SaveConflict {
  /** What the server has now; null when the map was deleted elsewhere. */
  latest: MindMap | null;
}

export interface MapSaverDeps {
  save: (expectedVersion: number, content: MapContent) => Promise<ContentSaveResult>;
  fetchLatest: () => Promise<MindMap | undefined>;
}

export interface MapSaverEvents {
  onStatus?: (status: SaverStatus) => void;
  /** The server holds `savedKey` at `version`. */
  onSaved?: (version: number, savedKey: string) => void;
  /** The name, folder or favorite changed elsewhere; content is unaffected. */
  onRemoteUpdate?: (latest: MindMap) => void;
  onConflict?: (conflict: SaveConflict) => void;
  onError?: (error: unknown) => void;
}

/** Re-saves on top of a metadata-only change at most this many times in a row. */
const MAX_REBASES = 3;
/**
 * Saves that may have reached the server although no answer came back, remembered by content key
 * so a later "stale" caused by them isn't taken for an edit made elsewhere. Kept short (keys hold
 * the whole content, images included): forgetting one only means asking the person, never
 * overwriting.
 */
const MAX_UNCONFIRMED = 3;

export function createMapSaver(
  initial: { version: number; content: MapContent },
  deps: MapSaverDeps,
  events: MapSaverEvents = {},
) {
  let version = initial.version;
  let savedKey = mapContentKey(initial.content);
  let pending: { content: MapContent; key: string } | null = null;
  let inFlightKey: string | null = null;
  let blocked = false;
  let unconfirmed: string[] = [];
  // The saved content as the tree view rearranged it on this screen (see `adopt`).
  let adoptedKey: string | null = null;

  const block = (latest: MindMap | null) => {
    blocked = true;
    events.onStatus?.("conflict");
    events.onConflict?.({ latest });
  };

  const send = async (job: { content: MapContent; key: string }) => {
    for (let attempt = 0; ; attempt += 1) {
      const result = await deps.save(version, job.content);
      if (result.status === "saved") {
        version = result.version;
        savedKey = job.key;
        adoptedKey = null;
        unconfirmed = [];
        events.onSaved?.(version, job.key);
        return;
      }
      if (result.status === "missing") return block(null);

      const latest = await deps.fetchLatest();
      if (!latest) return block(null);
      const latestKey = mapContentKey(latest);
      const latestVersion = latest.version ?? result.version;
      if (latestKey === job.key) {
        version = latestVersion;
        savedKey = job.key;
        adoptedKey = null;
        unconfirmed = [];
        events.onRemoteUpdate?.(latest);
        events.onSaved?.(version, job.key);
        return;
      }
      // The server's content is ours: what we last confirmed, or an earlier save of this tab whose
      // answer was lost. Only the name, folder or favorite may have changed on top of it.
      const ours = latestKey === savedKey || unconfirmed.includes(latestKey);
      if (!ours || attempt >= MAX_REBASES) return block(latest);
      version = latestVersion;
      if (latestKey !== savedKey) {
        savedKey = latestKey;
        adoptedKey = null;
        unconfirmed = [];
        events.onSaved?.(version, latestKey);
      }
      events.onRemoteUpdate?.(latest);
    }
  };

  /** The server holds this content, or the same with the tree view's own arrangement. */
  const isSettled = (key: string) =>
    unconfirmed.length === 0 && (key === savedKey || key === adoptedKey);

  const flush = async (): Promise<void> => {
    if (blocked || inFlightKey !== null || !pending) return;
    const job = pending;
    pending = null;
    inFlightKey = job.key;
    try {
      await send(job);
    } catch (error) {
      inFlightKey = null;
      // It may have been written anyway; kept for the next try (next change, leaving or hiding).
      unconfirmed = [...unconfirmed.filter((key) => key !== job.key), job.key].slice(
        -MAX_UNCONFIRMED,
      );
      pending ??= job;
      events.onStatus?.("local");
      events.onError?.(error);
      return;
    }
    inFlightKey = null;
    if (blocked) {
      pending ??= job;
      return;
    }
    if (pending) return flush();
    events.onStatus?.("saved");
  };

  return {
    /** Records the editor's current content; true when it still has to reach the server. */
    change(content: MapContent): boolean {
      const key = mapContentKey(content);
      // Nothing to send only when the server is known to hold this content: it is what is being
      // sent now, or what was last confirmed with no unanswered save since (an unanswered save may
      // have left something else on the server, e.g. before an undo).
      const settled = inFlightKey !== null ? key === inFlightKey : isSettled(key);
      pending = settled ? null : { content, key };
      if (!blocked) {
        if (pending || inFlightKey !== null) events.onStatus?.("saving");
        else events.onStatus?.("saved");
      }
      return pending !== null;
    },
    flush,
    /**
     * The tree view rearranged `before` into `after` because balloons measured differently here
     * (another font or device). That is not an edit: opening a map must not write it, or it would
     * conflict with someone editing it elsewhere. The new positions go along with the next real
     * edit. Refused (false) when `before` still has anything to save, so no edit is ever hidden.
     */
    adopt(before: MapContent, after: MapContent): boolean {
      if (blocked || pending || inFlightKey !== null || !isSettled(mapContentKey(before)))
        return false;
      const key = mapContentKey(after);
      adoptedKey = key === savedKey ? null : key;
      return true;
    },
    /** A save is on its way to the server. */
    sending: () => inFlightKey !== null,
    /** Server version the current edits are based on. */
    version: () => version,
    /** Content key the server is known to hold. */
    savedKey: () => savedKey,
    blocked: () => blocked,
  };
}

export type MapSaver = ReturnType<typeof createMapSaver>;
