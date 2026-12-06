// Git log graph lanes. Commits are in log order (children before parents);
// each row records the half-edges above and below its node so the renderer can
// draw the full rail, merges and converging child lanes.
import type { CommitRow } from "./git";
import { T } from "./theme";

export const GRAPH_LANE = 12;
const GRAPH_COLOR_COUNT = 7;

export type GraphSegment = {
  from: number;
  to: number;
  color: number;
  dashed: boolean;
};

export type GraphRow = {
  commit: CommitRow;
  lane: number;
  color: number;
  up: GraphSegment[];
  down: GraphSegment[];
  width: number;
  merge: boolean;
};

type Lane = {
  id: string;
  color: number;
  dashed: boolean;
};

function parentsOf(commit: CommitRow): string[] {
  const filtered = commit.graphParents;
  if (Array.isArray(filtered) && filtered.length > 0) return filtered;
  return Array.isArray(commit.parents) ? commit.parents : [];
}

function firstFree(lanes: (Lane | null)[]): number {
  const index = lanes.findIndex((lane) => lane === null);
  return index >= 0 ? index : lanes.length;
}

function trim(lanes: (Lane | null)[]): void {
  while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();
}

/** Lays out every commit with unlimited lanes. Freed gaps are reused; a merge
 *  parent takes a free lane to the right and the first parent keeps the node's
 *  lane. There is no lane cap or fragment collapsing. */
export function buildGraphRows(commits: CommitRow[]): GraphRow[] {
  const lanes: (Lane | null)[] = [];
  let nextColor = 0;
  const color = () => nextColor++ % GRAPH_COLOR_COUNT;
  const rows: GraphRow[] = [];

  for (const commit of commits) {
    const parents = parentsOf(commit);
    const dashed = commit.graphDashed ?? commit.dashed ?? [];
    let lane = lanes.findIndex((item) => item?.id === commit.id);
    const isTip = lane < 0;
    if (isTip) {
      lane = firstFree(lanes);
      if (lane >= lanes.length) lanes.push(null);
      lanes[lane] = { id: commit.id, color: color(), dashed: false };
    }
    const node = lanes[lane] as Lane;
    const nodeColor = node.color;

    const up: GraphSegment[] = [];
    lanes.forEach((item, index) => {
      if (!item) return;
      // A newly allocated lane has no row above it: this is a branch tip, not
      // an incoming edge. Only lanes that already existed before this row draw
      // the upper half of the node.
      if (isTip && index === lane) return;
      up.push({
        from: index,
        to: item.id === commit.id ? lane : index,
        color: item.color,
        dashed: item.dashed,
      });
    });

    for (let index = 0; index < lanes.length; index++) {
      if (index === lane || lanes[index]?.id === commit.id) lanes[index] = null;
    }

    const down: GraphSegment[] = [];
    lanes.forEach((item, index) => {
      if (item) down.push({ from: index, to: index, color: item.color, dashed: item.dashed });
    });

    parents.forEach((parent, index) => {
      const isDashed = !!dashed[index];
      if (index === 0) {
        lanes[lane] = { id: parent, color: nodeColor, dashed: isDashed };
        down.push({ from: lane, to: lane, color: nodeColor, dashed: isDashed });
        return;
      }
      let slot = lanes.findIndex((item) => item?.id === parent);
      let segmentColor: number;
      if (slot < 0) {
        slot = firstFree(lanes);
        if (slot >= lanes.length) lanes.push(null);
        segmentColor = color();
        lanes[slot] = { id: parent, color: segmentColor, dashed: isDashed };
      } else {
        segmentColor = lanes[slot]!.color;
      }
      down.push({ from: lane, to: slot, color: segmentColor, dashed: isDashed });
    });

    if (parents.length === 0) lanes[lane] = null;
    trim(lanes);

    let width = Math.max(lane + 1, lanes.length);
    for (const segment of [...up, ...down]) width = Math.max(width, segment.from + 1, segment.to + 1);
    rows.push({
      commit,
      lane,
      color: nodeColor,
      up,
      down,
      width,
      merge: parents.length > 1,
    });
  }
  // The visible page has no row beyond its first and last: do not draw an
  // incoming half-line above the first node or a dangling half-line below the
  // last node.
  if (rows.length > 0) {
    rows[0].up = [];
    rows[rows.length - 1].down = [];
  }
  return rows;
}

export function maxGraphWidth(rows: GraphRow[]): number {
  return rows.reduce((max, row) => Math.max(max, row.width), 0);
}

export function graphColor(index: number): string {
  const palette = [T.link, T.success, T.warning, T.accent, T.diffAddSign, T.info, T.danger];
  return palette[index % palette.length];
}
