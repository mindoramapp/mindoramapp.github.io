// In-memory stand-in for the Supabase client, limited to what src/store/maps.ts uses on the
// mind_maps table. It mirrors the database rules that matter for lost edits (see
// supabase/migrations/20260926000000_saas_foundation.sql): the before-write trigger bumps
// `version` when content or metadata changes (not the viewport), and save_map only writes when
// the caller has the latest version. Rows are stored as JSON, as JSONB would return them.

type Row = Record<string, unknown> & { id: string; version: number };

const CONTENT_FIELDS = [
  "title",
  "description",
  "nodes",
  "edges",
  "folder_id",
  "mode",
  "is_favorite",
  "deleted_at",
  "parent_map_id",
];

const clone = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);

export function createFakeSupabase() {
  const rows = new Map<string, Row>();
  const calls: { table: string; op: string; payload?: unknown }[] = [];
  let clock = Date.parse("2026-12-24T12:00:00Z");
  /** Set to make the next N writes fail after the server stored them (lost response). */
  let dropResponses = 0;
  /** Set to lose the answer of the next N content saves that save_map actually writes. */
  let dropSaves = 0;

  const write = (next: Record<string, unknown>, old: Row | undefined): Row => {
    clock += 1000;
    const stamp = new Date(clock).toISOString();
    if (!old) return { ...clone(next), version: 1, updated_at: stamp } as unknown as Row;
    const changed = CONTENT_FIELDS.some(
      (field) =>
        field in next && JSON.stringify(next[field] ?? null) !== JSON.stringify(old[field] ?? null),
    );
    const merged = { ...old, ...clone(next) } as Row;
    merged.version = changed ? old.version + 1 : old.version;
    merged.updated_at = changed ? stamp : old.updated_at;
    return merged;
  };

  const respond = <T>(value: T) => {
    if (dropResponses > 0) {
      dropResponses -= 1;
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    return Promise.resolve(value);
  };

  const from = (table: string) => {
    const filters: [string, unknown][] = [];
    let op: "select" | "update" | "upsert" | "delete" = "select";
    let payload: Record<string, unknown> | Record<string, unknown>[] | undefined;
    let single = false;

    const matching = () =>
      [...rows.values()].filter((row) => filters.every(([col, val]) => row[col] === val));

    const run = () => {
      calls.push({ table, op, payload: clone(payload) });
      if (table !== "mind_maps") return respond({ data: [], error: null });
      if (op === "select") {
        const found = matching().map(clone);
        return respond({ data: single ? (found[0] ?? null) : found, error: null });
      }
      if (op === "upsert") {
        for (const row of [payload].flat() as Record<string, unknown>[]) {
          const id = row.id as string;
          rows.set(id, write(row, rows.get(id)));
        }
        return respond({ data: null, error: null });
      }
      if (op === "update") {
        for (const row of matching()) rows.set(row.id, write(payload as Row, row));
        return respond({ data: null, error: null });
      }
      for (const row of matching()) rows.delete(row.id);
      return respond({ data: null, error: null });
    };

    const builder = {
      select: () => builder,
      order: () => builder,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return builder;
      },
      maybeSingle: () => {
        single = true;
        return builder;
      },
      upsert: (value: Record<string, unknown> | Record<string, unknown>[]) => {
        op = "upsert";
        payload = value;
        return builder;
      },
      update: (value: Record<string, unknown>) => {
        op = "update";
        payload = value;
        return builder;
      },
      delete: () => {
        op = "delete";
        return builder;
      },
      then: <A, B>(
        resolve: (value: { data: unknown; error: unknown }) => A,
        reject?: (reason: unknown) => B,
      ) => run().then(resolve, reject),
    };
    return builder;
  };

  const rpc = (name: string, args: Record<string, unknown>) => {
    calls.push({ table: "rpc", op: name, payload: clone(args) });
    if (name !== "save_map") return respond({ data: null, error: { message: "unknown rpc" } });
    const row = rows.get(args.p_map_id as string);
    if (!row) return respond({ data: null, error: { code: "P0002", message: "MAP_NOT_FOUND" } });
    if (row.version !== args.p_expected_version) {
      return respond({
        data: [{ ok: false, version: row.version, updated_at: row.updated_at }],
        error: null,
      });
    }
    const title =
      typeof args.p_title === "string" && args.p_title.trim() ? args.p_title : row.title;
    const next = write({ title, nodes: args.p_nodes, edges: args.p_edges }, row);
    rows.set(row.id, next);
    if (dropSaves > 0) {
      dropSaves -= 1;
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    return respond({
      data: [{ ok: true, version: next.version, updated_at: next.updated_at }],
      error: null,
    });
  };

  return {
    client: { from, rpc },
    rows,
    calls,
    /** The next `count` requests reach the server but their answer is lost on the way back. */
    /** The next `count` content saves are written, but their answer never comes back. */
    loseSaves(count = 1) {
      dropSaves = count;
    },
    loseResponses(count = 1) {
      dropResponses = count;
    },
  };
}
