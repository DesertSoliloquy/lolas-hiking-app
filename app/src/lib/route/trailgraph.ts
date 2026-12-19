// Finding the shortest way between two points along trail lines (for "follow trails" when
// planning a route). The trail lines become a network: wherever two lines share a point
// (within about 3 m) you can turn from one onto the other.

export type LonLat = [number, number]

const R = 6_371_000
function dist(a: LonLat, b: LonLat): number {
  const toR = Math.PI / 180
  const x = (b[0] - a[0]) * toR * Math.cos(((a[1] + b[1]) / 2) * toR)
  const y = (b[1] - a[1]) * toR
  return Math.sqrt(x * x + y * y) * R
}

/** Nearest point on segment a-b to p, and how far along it (0..1). Flat-earth maths is fine over a few hundred metres. */
function project(p: LonLat, a: LonLat, b: LonLat): { pt: LonLat; t: number } {
  const k = Math.cos((p[1] * Math.PI) / 180)
  const ax = a[0] * k
  const bx = b[0] * k
  const px = p[0] * k
  const dx = bx - ax
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  let t = len2 ? ((px - ax) * dx + (p[1] - a[1]) * dy) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  return { pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t }
}

const GRID = 30_000 // about 3 m: points closer than this are the same junction
const keyOf = (p: LonLat) => `${Math.round(p[0] * GRID)},${Math.round(p[1] * GRID)}`

interface Graph {
  pos: LonLat[]
  adj: { to: number; w: number }[][]
  segs: [number, number][] // every line piece, as node pairs, for finding the nearest trail
}

export function buildGraph(lines: LonLat[][]): Graph {
  const ids = new Map<string, number>()
  const pos: LonLat[] = []
  const adj: { to: number; w: number }[][] = []
  const segs: [number, number][] = []
  const node = (p: LonLat) => {
    const k = keyOf(p)
    let i = ids.get(k)
    if (i === undefined) {
      i = pos.length
      ids.set(k, i)
      pos.push(p)
      adj.push([])
    }
    return i
  }
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = node(line[i - 1])
      const b = node(line[i])
      if (a === b) continue
      const w = dist(pos[a], pos[b])
      adj[a].push({ to: b, w })
      adj[b].push({ to: a, w })
      segs.push([a, b])
    }
  }
  return { pos, adj, segs }
}

function nearest(g: Graph, p: LonLat) {
  let best = { d: Infinity, seg: -1, pt: p as LonLat, t: 0 }
  g.segs.forEach(([a, b], i) => {
    const pr = project(p, g.pos[a], g.pos[b])
    const d = dist(p, pr.pt)
    if (d < best.d) best = { d, seg: i, pt: pr.pt, t: pr.t }
  })
  return best
}

/**
 * The way from `from` to `to` along the trails, or null when either point is more than
 * `maxSnapM` metres from a trail or the trails do not connect.
 */
export function routeAlongTrails(g: Graph, from: LonLat, to: LonLat, maxSnapM = 250): LonLat[] | null {
  if (!g.segs.length) return null
  const A = nearest(g, from)
  const B = nearest(g, to)
  if (A.d > maxSnapM || B.d > maxSnapM) return null
  const [a0, a1] = g.segs[A.seg]
  const [b0, b1] = g.segs[B.seg]
  // Same piece of trail: straight along it.
  if (A.seg === B.seg) return [A.pt, B.pt]

  // Dijkstra from the start point (two virtual first steps onto its piece's ends).
  const n = g.pos.length
  const best = new Float64Array(n).fill(Infinity)
  const prev = new Int32Array(n).fill(-1)
  const heap: [number, number][] = []
  const push = (d: number, i: number) => {
    heap.push([d, i])
    let c = heap.length - 1
    while (c > 0) {
      const p = (c - 1) >> 1
      if (heap[p][0] <= heap[c][0]) break
      ;[heap[p], heap[c]] = [heap[c], heap[p]]
      c = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let c = 0
      for (;;) {
        const l = 2 * c + 1
        const r = l + 1
        let m = c
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === c) break
        ;[heap[m], heap[c]] = [heap[c], heap[m]]
        c = m
      }
    }
    return top
  }
  const START = -2
  for (const s of [a0, a1]) {
    const d = dist(A.pt, g.pos[s])
    if (d < best[s]) {
      best[s] = d
      prev[s] = START
      push(d, s)
    }
  }
  const goal = new Map<number, number>([
    [b0, dist(g.pos[b0], B.pt)],
    [b1, dist(g.pos[b1], B.pt)],
  ])
  let bestEnd = -1
  let bestTotal = Infinity
  while (heap.length) {
    const [d, i] = pop()
    if (d > best[i]) continue
    if (d >= bestTotal) break
    const tail = goal.get(i)
    if (tail !== undefined && d + tail < bestTotal) {
      bestTotal = d + tail
      bestEnd = i
    }
    for (const e of g.adj[i]) {
      const nd = d + e.w
      if (nd < best[e.to]) {
        best[e.to] = nd
        prev[e.to] = i
        push(nd, e.to)
      }
    }
  }
  if (bestEnd < 0) return null
  const path: LonLat[] = [B.pt]
  for (let i = bestEnd; i >= 0; i = prev[i]) path.push(g.pos[i])
  path.push(A.pt)
  return path.reverse()
}
