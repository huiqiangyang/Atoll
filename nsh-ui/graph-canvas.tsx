import { Canvas } from "nsh";
import type { CanvasRenderingContext2D } from "nsh";

import { T } from "./theme";
import { GRAPH_LANE, graphColor, type GraphRow, type GraphSegment } from "./git-graph";

const HEIGHT = 26;

function x(lane: number): number {
  return GRAPH_LANE / 2 + lane * GRAPH_LANE;
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  segment: GraphSegment,
  fromY: number,
  toY: number,
  muted: boolean,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x(segment.from), fromY);
  ctx.lineTo(x(segment.to), toY);
  ctx.lineWidth = muted ? 1 : 1.4;
  ctx.lineCap = "square";
  ctx.strokeStyle = graphColor(segment.color);
  ctx.globalAlpha = muted ? 0.55 : 1;
  ctx.setLineDash(segment.dashed ? [2, 2] : []);
  ctx.stroke();
  ctx.restore();
}

export function GraphCanvas(props: { row: GraphRow; width: number; height?: number }) {
  const row = props.row;
  const width = Math.max(1, props.width) * GRAPH_LANE;
  const height = props.height ?? HEIGHT;
  return (
    <Canvas
      testID={`commit-graph-${row.commit.shortId}`}
      accessibilityLabel={row.merge ? "Merge commit graph" : "Commit graph"}
      style={{ width, height, flexShrink: 0 }}
      draw={(ctx, size) => {
        const cy = size.height / 2;
        ctx.clearRect(0, 0, size.width, size.height);
        for (const segment of row.up) drawSegment(ctx, segment, 0, cy, false);
        for (const segment of row.down) drawSegment(ctx, segment, cy, size.height, false);
        const cx = x(row.lane);
        ctx.beginPath();
        ctx.arc(cx, cy, row.merge ? 4.5 : 3.8, 0, Math.PI * 2);
        ctx.fillStyle = graphColor(row.color);
        ctx.fill();
        if (row.commit.refs.includes("HEAD")) {
          ctx.beginPath();
          ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = T.fgStrong;
          ctx.stroke();
        }
      }}
    />
  );
}
