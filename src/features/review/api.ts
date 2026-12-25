import { supabase } from "@/lib/supabase";
import { getMap, saveMapContent, type MapOwner, type MindMap } from "@/store/maps";
import type { Grade, ReviewState } from "./scheduler";

interface ReviewCardRow {
  node_id: string;
  ease: number;
  interval_days: number;
  reps: number;
  lapses: number;
  due_at: string;
  last_grade: Grade | null;
  last_reviewed_at: string | null;
}

const COLUMNS = "node_id, ease, interval_days, reps, lapses, due_at, last_grade, last_reviewed_at";

const fromRow = (row: ReviewCardRow): ReviewState => ({
  ease: row.ease,
  intervalDays: row.interval_days,
  reps: row.reps,
  lapses: row.lapses,
  dueAt: row.due_at,
  lastGrade: row.last_grade,
  lastReviewedAt: row.last_reviewed_at,
});

/**
 * Whether this map can be reviewed on the user's plan (Free reviews a single map; maps already
 * under review stay available). The database enforces the same rule on every save.
 */
export const canReviewMap = async (mapId: string): Promise<boolean> => {
  if (!supabase) return true;
  const { data, error } = await supabase.rpc("can_review_map", { p_map_id: mapId });
  if (error) throw error;
  return data === true;
};

export const loadReviewStates = async (mapId: string): Promise<Map<string, ReviewState>> => {
  if (!supabase) return new Map();
  const { data, error } = await supabase.from("review_cards").select(COLUMNS).eq("map_id", mapId);
  if (error) throw error;
  return new Map((data as ReviewCardRow[]).map((row) => [row.node_id, fromRow(row)]));
};

/** The database answers at most this many rows at a time. */
const PAGE = 1000;
const MAX_PAGES = 10;

/** Everything the learner has reviewed, by map. */
export const loadAllReviewStates = async (
  userId: string,
): Promise<Map<string, Map<string, ReviewState>>> => {
  const byMap = new Map<string, Map<string, ReviewState>>();
  if (!supabase) return byMap;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabase
      .from("review_cards")
      .select(`map_id, ${COLUMNS}`)
      .eq("user_id", userId)
      .order("map_id")
      .order("node_id")
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw error;
    const rows = data as unknown as (ReviewCardRow & { map_id: string })[];
    for (const row of rows) {
      if (!byMap.has(row.map_id)) byMap.set(row.map_id, new Map());
      byMap.get(row.map_id)!.set(row.node_id, fromRow(row));
    }
    if (rows.length < PAGE) break;
  }
  return byMap;
};

/**
 * Writes (or removes) the exam day on the map's central idea. If the map changed somewhere else in
 * the meantime, starts again from the newer one instead of overwriting it.
 */
export const saveExamDate = async (
  map: MindMap,
  owner: MapOwner,
  examDate: string | null,
): Promise<MindMap> => {
  let current = map;
  for (let attempt = 0; attempt < 2; attempt++) {
    const nodes = current.nodes.map((node) => {
      if (!node.data.isRoot) return node;
      const data = { ...node.data };
      if (examDate) data.examDate = examDate;
      else delete data.examDate;
      return { ...node, data };
    });
    const result = await saveMapContent(current, current.version ?? 1, {
      nodes,
      edges: current.edges,
    });
    if (result.status === "saved") return { ...current, nodes, version: result.version };
    const newer = result.status === "stale" ? await getMap(map.id, owner) : null;
    if (!newer) break;
    current = newer;
  }
  throw new Error("Não foi possível guardar a data da prova.");
};

export const saveReviewState = async (
  userId: string,
  mapId: string,
  nodeId: string,
  state: ReviewState,
) => {
  if (!supabase) return;
  const { error } = await supabase.from("review_cards").upsert(
    {
      user_id: userId,
      map_id: mapId,
      node_id: nodeId,
      ease: state.ease,
      interval_days: state.intervalDays,
      reps: state.reps,
      lapses: state.lapses,
      due_at: state.dueAt,
      last_grade: state.lastGrade,
      last_reviewed_at: state.lastReviewedAt,
    },
    { onConflict: "user_id,map_id,node_id" },
  );
  if (error) throw error;
};
