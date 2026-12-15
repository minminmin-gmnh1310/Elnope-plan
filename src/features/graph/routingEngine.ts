import type { DependencyEdgeRecord, EdgeStyleId } from '@/shared/types/domain';
import { edgeHandles } from '@/features/dependencies/dependencyEngine';

export type Point = { x: number; y: number };
export type Box = Point & { id: string; width: number; height: number };
type Side = 'top' | 'bottom' | 'left' | 'right';
export type Port = { id: string; type: 'source' | 'target'; side: Side; offset: number };
export type LayoutHints = {
  boxes: Map<string, Box>;
  paths: Map<string, Point[]>;
  horizontal: boolean;
};
type Segment = [Point, Point];
type Route = { points: Point[]; direct: boolean };
export type Routing = { ports: Map<string, Port[]>; routes: Map<string, Route> };
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const compact = (points: Point[]) => {
  const out: Point[] = [];
  for (const p of points) {
    const a = out.at(-2),
      b = out.at(-1);
    if (b && !distance(b, p)) continue;
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
};

export function crosses(a: Point, b: Point, box: Box, pad = 10) {
  return (
    Math.max(a.x, b.x) > box.x - pad &&
    Math.min(a.x, b.x) < box.x + box.width + pad &&
    Math.max(a.y, b.y) > box.y - pad &&
    Math.min(a.y, b.y) < box.y + box.height + pad
  );
}
function clear(points: Point[], boxes: Box[], pad = 10) {
  return points.every((p, i) => !i || !boxes.some((b) => crosses(points[i - 1], p, b, pad)));
}

function penalty(a: Point, b: Point, used: Segment[]) {
  let cost = distance(a, b);
  const vertical = a.x === b.x;
  const [u, v] = vertical ? (['x', 'y'] as const) : (['y', 'x'] as const);
  const low = Math.min(a[v], b[v]),
    high = Math.max(a[v], b[v]);
  for (const [c, d] of used) {
    if (c[u] === d[u]) {
      if (
        Math.abs(c[u] - a[u]) < 11 &&
        Math.max(c[v], d[v]) > low &&
        Math.min(c[v], d[v]) < high
      )
        cost += 800;
    } else if (
      c[v] >= low &&
      c[v] <= high &&
      a[u] >= Math.min(c[u], d[u]) &&
      a[u] <= Math.max(c[u], d[u])
    )
      cost += 55;
  }
  return cost;
}

// Fallback for staggered rows where no single free corridor spans both endpoints.
// Search only lines through obstacle boundaries and ports, never individual pixels.
function detour(a: Point, b: Point, boxes: Box[], used: Segment[], pad: number) {
  const xs = new Set([a.x, b.x]),
    ys = new Set([a.y, b.y]);
  for (const r of boxes) {
    xs.add(r.x - pad).add(r.x + r.width + pad);
    ys.add(r.y - pad).add(r.y + r.height + pad);
  }
  const x = [...xs].sort((a, b) => a - b),
    y = [...ys].sort((a, b) => a - b);
  type Step = { i: number; j: number; p: Point; cost: number; score: number; prev?: Step };
  const open: Step[] = [{ i: x.indexOf(a.x), j: y.indexOf(a.y), p: a, cost: 0, score: 0 }];
  const best = new Map<number, number>();
  while (open.length) {
    const current = open.pop()!;
    const { p, i, j } = current;
    if (!distance(p, b)) {
      const path: Point[] = [];
      for (let s: Step | undefined = current; s; s = s.prev) path.push(s.p);
      return compact(path.reverse());
    }
    for (const [k, l] of [
      [i + 1, j],
      [i - 1, j],
      [i, j + 1],
      [i, j - 1],
    ]) {
      if (x[k] === undefined || y[l] === undefined) continue;
      const next = { x: x[k], y: y[l] };
      const key = (l * x.length + k) * 2 + Number(i === k);
      const cost =
        current.cost +
        penalty(p, next, used) +
        (current.prev && (current.prev.i === i) !== (i === k) ? 32 : 0);
      if (cost >= (best.get(key) ?? Infinity) || boxes.some((r) => crosses(p, next, r, pad)))
        continue;
      best.set(key, cost);
      const score = cost + distance(next, b);
      let at = open.length;
      while (at && open[at - 1].score < score) at--;
      open.splice(at, 0, { i: k, j: l, p: next, cost, score, prev: current });
    }
  }
}

function route(start: Point, end: Point, from: Side, to: Side, boxes: Box[], used: Segment[]) {
  const step = (p: Point, side: Side) => ({
    x: p.x + (side === 'left' ? -24 : side === 'right' ? 24 : 0),
    y: p.y + (side === 'top' ? -24 : side === 'bottom' ? 24 : 0),
  });
  const a = step(start, from),
    b = step(end, to);
  const midX = (a.x + b.x) / 2,
    midY = (a.y + b.y) / 2;
  let best: Point[] | undefined,
    score = Infinity;
  function consider(path: Point[]) {
    const candidate = compact([start, ...path, end]);
    if (!clear(path, boxes)) return;
    let cost = candidate.length * 32;
    for (let i = 1; i < candidate.length; i++)
      cost += penalty(candidate[i - 1], candidate[i], used);
    if (cost < score) {
      best = candidate;
      score = cost;
    }
  }
  const viaX = (x: number) => consider([a, { x, y: a.y }, { x, y: b.y }, b]);
  const viaY = (y: number) => consider([a, { x: a.x, y }, { x: b.x, y }, b]);
  for (const shift of [0, -16, 16, -32, 32]) {
    viaY(midY + shift);
    viaX(midX + shift);
    if (score <= distance(start, end) + 128) break;
  }
  if (score > distance(start, end) + 220) {
    const lanes = new Set<number>();
    const vertical = from === 'top' || from === 'bottom';
    for (const r of boxes) {
      if (vertical) lanes.add(r.x - 28).add(r.x + r.width + 28);
      else lanes.add(r.y - 28).add(r.y + r.height + 28);
    }
    const center = vertical ? midX : midY;
    for (const lane of [...lanes].sort((x, y) => Math.abs(x - center) - Math.abs(y - center))) {
      if (Math.abs(lane - center) * 2 > score) break;
      if (vertical) viaX(lane);
      else viaY(lane);
      // Approach adjacent targets on distinct tracks, even for long bypasses.
      if (vertical && Math.abs(a.y - b.y) > 120) {
        const sign = Math.sign(b.y - a.y);
        for (const dy of [16, 32])
          consider([
            a,
            { x: lane, y: a.y },
            { x: lane, y: b.y - sign * dy },
            { x: b.x, y: b.y - sign * dy },
            b,
          ]);
      }
    }
  }
  if (best) return best;
  const path = detour(a, b, boxes, used, 14) ?? detour(a, b, boxes, used, 2);
  // Overlapping cards may bury a port. Keep its actual endpoints even then.
  return compact([start, ...(path ?? [a, { x: b.x, y: a.y }, b]), end]);
}

function anchor(r: Box, p: Port) {
  const { side, offset } = p;
  return {
    x: r.x + r.width * (side === 'left' ? 0 : side === 'right' ? 1 : offset),
    y: r.y + r.height * (side === 'top' ? 0 : side === 'bottom' ? 1 : offset),
  };
}
function sameBox(a: Box, b?: Box) {
  return b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export function routeGraph(
  boxes: Box[],
  edges: DependencyEdgeRecord[],
  hints?: LayoutHints,
  previous?: Routing
): Routing {
  const lookup = new Map(boxes.map((r) => [r.id, r]));
  const ports = new Map<string, Port[]>(),
    routes = new Map<string, Route>();
  const lanes = new Map<string, Map<Side, { port: Port; order: number; fixed?: number }[]>>();
  const ends = new Map<string, [Port, Port]>();
  const preferred = new Map<string, Point[]>();
  function add(
    node: Box,
    peer: Box,
    id: string,
    side: Side,
    type: Port['type'],
    point?: Point
  ) {
    const horizontal = side === 'top' || side === 'bottom';
    const port = { id, type, side, offset: 0.5 };
    const bySide =
      lanes.get(node.id) ?? new Map<Side, { port: Port; order: number; fixed?: number }[]>();
    const group = bySide.get(side) ?? [];
    const fixed = point
      ? horizontal
        ? (point.x - node.x) / node.width
        : (point.y - node.y) / node.height
      : undefined;
    group.push({ port, order: horizontal ? peer.x : peer.y, fixed });
    bySide.set(side, group);
    lanes.set(node.id, bySide);
    return port;
  }
  for (const e of edges) {
    const s = lookup.get(e.sourceNodeId)!,
      t = lookup.get(e.targetNodeId)!;
    const hint =
      hints && sameBox(s, hints.boxes.get(s.id)) && sameBox(t, hints.boxes.get(t.id))
        ? hints.paths.get(e.id)
        : undefined;
    const horizontal = hint
      ? hints?.horizontal
      : Math.abs(s.x - t.x) > s.width + 50 &&
        Math.abs(s.y - t.y) < Math.max(s.height, t.height) + 48;
    let from: Side = horizontal ? 'right' : 'bottom',
      to: Side = horizontal ? 'left' : 'top';
    if (horizontal && s.x > t.x) {
      from = 'left';
      to = 'right';
    }
    if (!horizontal && t.y < s.y + s.height + 48) {
      if (s.y >= t.y + t.height + 48) {
        from = 'top';
        to = 'bottom';
      } else if (s.x + s.width + 48 <= t.x || t.x + t.width + 48 <= s.x) {
        from = s.x < t.x ? 'right' : 'left';
        to = from === 'left' ? 'right' : 'left';
      } else if (s.y + s.height <= t.y || t.y + t.height <= s.y) {
        // A short gap cannot fit both arrow stems. Go around the outside.
        from = to = s.x <= t.x ? 'left' : 'right';
      } else {
        from = to = s.y <= t.y ? 'top' : 'bottom';
      }
    }
    const { sourceHandle, targetHandle } = edgeHandles(e.id);
    if (hint) preferred.set(e.id, hint);
    ends.set(e.id, [
      add(s, t, e.sourceHandle ?? sourceHandle, from, 'source', hint?.[0]),
      add(t, s, e.targetHandle ?? targetHandle, to, 'target', hint?.at(-1)),
    ]);
  }
  for (const r of boxes) {
    const list: Port[] = [];
    for (const group of lanes.get(r.id)?.values() ?? []) {
      group.sort((a, b) => a.order - b.order || a.port.id.localeCompare(b.port.id));
      const fixed = group.every((item) => item.fixed !== undefined);
      group.forEach(({ port, fixed: offset }, i) => {
        port.offset = fixed ? offset! : (i + 1) / (group.length + 1);
        list.push(port);
      });
    }
    for (const type of ['source', 'target'] as const)
      if (!list.some((p) => p.type === type)) {
        const side = type === 'source' ? 'bottom' : 'top';
        list.push({
          type,
          id: type === 'source' ? 'out' : 'in',
          side,
          offset: list.some((p) => p.side === side) ? 0.08 : 0.5,
        });
      }
    const old = previous?.ports.get(r.id);
    ports.set(
      r.id,
      old &&
        old.length === list.length &&
        list.every(
          (p, i) => p.id === old[i].id && p.side === old[i].side && p.offset === old[i].offset
        )
        ? old
        : list
    );
  }
  const used: Segment[] = [];
  for (const e of edges) {
    const [from, to] = ends.get(e.id)!;
    const s = lookup.get(e.sourceNodeId)!,
      t = lookup.get(e.targetNodeId)!;
    const a = anchor(s, from),
      b = anchor(t, to);
    const others = boxes.filter((r) => r !== s && r !== t);
    const prior = previous?.routes.get(e.id);
    const hint = preferred.get(e.id);
    const fits = (p: Point[]) =>
      distance(a, p[0]) < 0.01 && distance(b, p.at(-1)!) < 0.01 && clear(p, others);
    const direct =
      clear([a, b], others) &&
      ((from.side === 'bottom' && to.side === 'top' && b.y > a.y) ||
        (from.side === 'right' && to.side === 'left' && b.x > a.x));
    const reuse =
      prior &&
      previous?.routes.size === edges.length &&
      fits(prior.points) &&
      prior.direct === direct;
    const points =
      hint && fits(hint)
        ? hint
        : reuse
          ? prior.points
          : route(a, b, from.side, to.side, boxes, used);
    routes.set(e.id, prior && points === prior.points ? prior : { points, direct });
    for (let i = 1; i < points.length; i++) used.push([points[i - 1], points[i]]);
  }
  return { ports, routes };
}

export function roundedPath(points: Point[], style: EdgeStyleId = 'smoothstep') {
  let d = 'M ' + points[0].x + ' ' + points[0].y;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const r = Math.min(
      style === 'straight' ? 0 : style === 'bezier' ? 18 : 10,
      distance(a, b) / 2,
      distance(b, c) / 2
    );
    const near = (p: Point) =>
      [b.x + Math.sign(p.x - b.x) * r, b.y + Math.sign(p.y - b.y) * r].join(' ');
    d += ' L ' + near(a) + ' Q ' + b.x + ' ' + b.y + ' ' + near(c);
  }
  const end = points.at(-1)!;
  return d + ' L ' + end.x + ' ' + end.y;
}
