/**
 * Contours at a fixed distance from a shore, worked out once, so a drawing
 * strokes a thin path where a mask would stroke a very broad one.
 */

/**
 * The box the contours are read over and the spacing of its samples.
 */
export interface Lattice {
  height: number
  step: number
  width: number
  x: number
  y: number
}

interface Segment {
  x0: number
  x1: number
  y0: number
  y1: number
}

/** A sample on the rim lies outside every contour, so each one closes. */
const OUTSIDE = 1e6

const NEIGHBORS = [
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1]
] as const

function distance({ x0, x1, y0, y1 }: Segment, x: number, y: number): number {
  const dx = x1 - x0
  const dy = y1 - y0
  const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - x0 - t * dx, y - y0 - t * dy)
}

/**
 * The segments a stroke of `shore` follows, and those closing its open
 * subpaths, which only a fill reads.
 */
function segments(shore: string): { drawn: Segment[]; filled: Segment[] } {
  const drawn: Segment[] = []
  const filled: Segment[] = []
  for (const part of shore.split('M').filter(Boolean)) {
    const at = (part.match(/-?\d*\.?\d+/gu) ?? []).map(Number)
    const count = at.length / 2
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count
      const segment = { x0: at[2 * i]!, x1: at[2 * j]!, y0: at[2 * i + 1]!, y1: at[2 * j + 1]! }
      filled.push(segment)
      if (j || part.includes('Z')) drawn.push(segment)
    }
  }
  return { drawn, filled }
}

/**
 * The distance of each sample from the shore, below zero on land. Each
 * sample beside a segment reads it directly, and two sweeps hand the nearest
 * segment on to the rest.
 */
function field(shore: string, { height, step, width, x, y }: Lattice) {
  const cols = Math.ceil(width / step) + 1
  const rows = Math.ceil(height / step) + 1
  const far = new Float64Array(cols * rows).fill(OUTSIDE)
  const nearest = new Int32Array(cols * rows).fill(-1)
  const { drawn, filled } = segments(shore)
  const read = (col: number, row: number, index: number): void => {
    const node = row * cols + col
    const d = distance(drawn[index]!, x + col * step, y + row * step)
    if (d < far[node]!) {
      far[node] = d
      nearest[node] = index
    }
  }
  const span = (a: number, b: number, from: number, count: number): [number, number] => [
    Math.max(0, Math.floor((Math.min(a, b) - from) / step)),
    Math.min(count - 1, Math.ceil((Math.max(a, b) - from) / step))
  ]
  for (const [index, { x0, x1, y0, y1 }] of drawn.entries()) {
    const [left, right] = span(x0, x1, x, cols)
    const [top, bottom] = span(y0, y1, y, rows)
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) read(col, row, index)
    }
  }
  for (const way of [1, -1, 1, -1]) {
    for (let i = 0; i < cols * rows; i++) {
      const node = way > 0 ? i : cols * rows - 1 - i
      const col = node % cols
      const row = (node - col) / cols
      for (const [dc, dr] of NEIGHBORS) {
        const c = col + way * dc
        const r = row + way * dr
        if (c < 0 || c >= cols || r < 0 || r >= rows) continue
        const index = nearest[r * cols + c]!
        if (index >= 0 && index !== nearest[node]) read(col, row, index)
      }
    }
  }
  submerge(far, cols, filled, { height, step, width, x, y })
  for (let col = 0; col < cols; col++) far[col] = far[(rows - 1) * cols + col] = OUTSIDE
  for (let row = 0; row < rows; row++) far[row * cols] = far[row * cols + cols - 1] = OUTSIDE
  return { cols, far, rows }
}

/**
 * Turns negative each sample of `far` that the fill of `filled` covers, row
 * by row, by the even-odd rule.
 */
function submerge(far: Float64Array, cols: number, filled: readonly Segment[], { step, x, y }: Lattice): void {
  const rows = far.length / cols
  const crossings = Array.from({ length: rows }, (): number[] => [])
  for (const { x0, x1, y0, y1 } of filled) {
    const first = Math.max(0, Math.ceil((Math.min(y0, y1) - y) / step))
    for (let row = first; row < rows && y + row * step < Math.max(y0, y1); row++) {
      crossings[row]!.push(x0 + ((y + row * step - y0) / (y1 - y0)) * (x1 - x0))
    }
  }
  for (const [row, at] of crossings.entries()) {
    at.sort((a, b) => a - b)
    let passed = 0
    for (let col = 0; col < cols; col++) {
      while (passed < at.length && at[passed]! < x + col * step) passed++
      if (passed % 2) far[row * cols + col] = -far[row * cols + col]!
    }
  }
}

/**
 * Reads the contours off `shore`, a path of straight segments. The function
 * returned writes the contour `level` units to sea, or inland below zero, as
 * closed subpaths found by marching squares.
 */
export function contours(shore: string, lattice: Lattice): (level: number) => string {
  const { cols, far, rows } = field(shore, lattice)
  const { step, x, y } = lattice
  return level => {
    const next = new Map<number, number>()
    for (let row = 0; row < rows - 1; row++) {
      for (let col = 0; col < cols - 1; col++) {
        const a = row * cols + col
        // One bit per corner inside, clockwise from the top left.
        const cell =
          +(far[a]! < level) |
          (+(far[a + 1]! < level) << 1) |
          (+(far[a + cols + 1]! < level) << 2) |
          (+(far[a + cols]! < level) << 3)
        if (cell === 0 || cell === 15) continue
        const inside = (side: number): number => (cell >> (side & 3)) & 1
        const sides = [2 * a, 2 * (a + 1) + 1, 2 * (a + cols), 2 * a + 1]
        for (let side = 0; side < 4; side++) {
          if (!inside(side) || inside(side + 1)) continue
          let to = (side + 1) % 4
          while (inside(to) || !inside(to + 1)) to = (to + 1) % 4
          next.set(sides[side]!, sides[to]!)
        }
      }
    }
    const point = (side: number): string => {
      const node = side >> 1
      const down = side & 1
      const from = far[node]!
      const share = (level - from) / (far[node + (down ? cols : 1)]! - from)
      const col = (node % cols) + (down ? 0 : share)
      const row = Math.floor(node / cols) + (down ? share : 0)
      return `${(x + col * step).toFixed(1)} ${(y + row * step).toFixed(1)}`
    }
    let path = ''
    for (const [start, second] of next) {
      if (!next.delete(start)) continue
      path += `M${point(start)}`
      for (let side = second; side !== start;) {
        path += `L${point(side)}`
        const after = next.get(side)!
        next.delete(side)
        side = after
      }
      path += 'Z'
    }
    return path
  }
}
