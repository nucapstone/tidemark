/**
 * The casebook's sea fills the ledger of 27, whose three verdicts settle on
 * Port Clyde.
 */
import { clamp, lerp, node } from '@tidemark/kit/drawing'

import * as schemas from '../../stage/schemas.ts'
import { opacityOf, uid } from '../../stage/svg.ts'
import { afterwards, away, type Reading, unclipCorner } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import { SCENE } from '../slides/casebook-data.ts'
import { fx } from '../slides/motion.ts'
import * as ledger from '../slides/tried-data.ts'
import * as frame from './frame.ts'
import { late, lifted, monotone, shored, waterOf } from './tide-sea.ts'

const COUNT = ledger.ROWS.reduce((total, row) => total + row.n, 0)
const FULL = 'light-dark(var(--tm-toronto), var(--tm-toronto-mid))'
const LAND = [1035, 1100, 1186, 1301, 1366, 1440, 1525, 1606, 1856]
/** The dividers that land short, by place from the floor, and the sound that opens each. */
const OPENS: Partial<Record<number, number>> = {
  2: 1070,
  5: 1136,
  11: 1350,
  14: 1421,
  19: 1570,
  20: 1541,
  23: 1651,
  25: 1891
}
/** The casebook sea's still lines, each its depth under the surface and its opacity. */
const SWELLS = [
  [30, 0.35],
  [62, 0.22],
  [96, 0.14]
] as const
/** The sounds that turn each still line to the page's color, west to east. */
const TURNS = [
  [145, 165, 185, 210],
  [346, 365, 381, 416],
  [435, 481, 515, 545]
] as const

/**
 * The parts of the veil the sea is drawn with.
 */
interface Sea {
  clip: SVGRectElement
  edge: SVGPathElement
  ends: ReturnType<typeof shored>
  sea: SVGPathElement
}

/**
 * Where the sea starts and where it ends up in the ledger's column, the times
 * it takes to get there, and the level it stands at on the way.
 */
function measured() {
  const { bar: top, cell, left, width } = ledger.LAY
  const { bed, left: west, right: east, water: shore } = SCENE
  const foot = top + COUNT * cell
  const pool = foot - 46
  const wide = east - west
  const center = west + wide / 2
  const column = left + width / 2
  const drop = bed - shore + 4
  return {
    bed,
    cell,
    center,
    centered: 1035 + late(775, center - column),
    column,
    foot,
    left,
    levelAt: monotone([
      [1035, pool],
      ...LAND.slice(1, -1).map((at, i) => [at, foot - 3 * (i + 2) * cell - 4] as const),
      [2211, top]
    ]),
    narrowed: 1035 + late(775, (wide - width + Math.abs(drop - 46)) / 2, (0.005 * (wide + drop)) / 2),
    pool,
    shore,
    top,
    west,
    wide,
    width
  }
}

/**
 * The sea's still lines cut into pieces, one for each of the ledger's dividers
 * from the floor up, their swell run `drift` sideways.
 */
function rulesOf(body: Element, drift: number, tank: ReturnType<typeof measured>) {
  const { cell, column, foot, left, levelAt, pool, shore, west, wide, width } = tank
  return Array.from({ length: COUNT - 1 }, (_, i) => {
    const line = i % 3
    const [depth, ink] = SWELLS[line]!
    const pieces = Math.ceil((COUNT - 1 - line) / 3)
    const nth = Math.floor(i / 3)
    const points = Array.from({ length: 16 }, (_point, n) => {
      const x = west + (wide * (nth + n / 15)) / pieces
      return { x, y: shore + depth + 2.5 * Math.sin(((x - drift) * Math.PI) / 40) }
    })
    const heights = points.map(({ y }) => y)
    const mx = west + (wide * (nth + 0.5)) / pieces
    const my = heights.reduce((total, y) => total + y, 0) / heights.length
    const colX = left + ((mx - west) * width) / wide
    const [w0, h0] = [wide / pieces, Math.max(...heights) - Math.min(...heights)]
    const under = 12 * (line + 1)
    const y = foot - (i + 1) * cell
    const at = LAND[nth]!
    return {
      colX,
      gathered: 1035 + late(775, Math.hypot(mx - colX, my - pool - under)),
      ink,
      land: at + late(170, Math.hypot(colX - column, levelAt(at) + under - y)),
      mx,
      my,
      open: OPENS[i],
      points,
      rule: node('path', { fill: 'none' }, body),
      shrunk: 1035 + late(775, (w0 - (w0 * width) / wide + h0) / 2, (0.005 * (w0 + h0)) / 2),
      turn: TURNS[line]![Math.min(3, Math.floor((nth * 4) / pieces))]!,
      under,
      y
    }
  })
}

/**
 * A painter of the sea as it draws into the column and climbs it, returning
 * the level its surface stands at.
 */
function filler(
  { clip, edge, ends, sea }: Sea,
  tank: ReturnType<typeof measured>,
  water: ReturnType<typeof waterOf>
): (ms: number) => number {
  const { bed, center, centered, column, foot, left, levelAt, narrowed, pool, shore, top, west, wide, width } = tank
  return ms => {
    const p = frame.move(ms, 260, 1035)
    const amplitude = 6 * (1 - frame.move(ms, 1500, 2061))
    const half = lerp(wide / 2, width / 2, frame.move(ms, 260, narrowed))
    const x = lerp(center, column, frame.move(ms, 260, centered)) - half
    const base = lerp(bed, foot, p)
    const level = levelAt(ms)
    const deep = clamp((pool - level) / (pool - top))
    let surface = ''
    for (let i = 0; i <= 192; i++) {
      const s = i / 192
      const still = shore + 4 * Math.sin(((west + wide * s - water.drift) * Math.PI) / 40)
      const y = lerp(still, level + amplitude * Math.sin(3 * Math.PI * s + ms / 140), p)
      surface += `${i ? 'L' : 'M'}${fx(x + 2 * half * s)} ${fx(y)}`
    }
    const [cx0, cy0] = [lerp(-200, left, p), lerp(-200, top - 2 * amplitude, p)]
    clip.setAttribute('x', fx(cx0))
    clip.setAttribute('y', fx(cy0))
    clip.setAttribute('width', fx(lerp(schemas.W + 200, left + width, p) - cx0))
    clip.setAttribute('height', fx(lerp(schemas.H + 200, foot, p) - cy0))
    clip.setAttribute('rx', fx(6 * p))
    ends.span(x, x + 2 * half, 1 - p)
    sea.setAttribute('d', `${surface}L${fx(x + 2 * half)} ${fx(base)}H${fx(x)}Z`)
    sea.style.fill = `color-mix(in srgb, ${FULL} ${fx(100 * deep)}%, ${water.body})`
    edge.setAttribute('d', surface)
    edge.style.stroke = `color-mix(in srgb, ${FULL} ${fx(100 * frame.move(ms, 2061, 2141))}%, ${water.ink})`
    return level
  }
}

/**
 * A painter of one divider: its piece gathers under the surface, turns to the
 * page's color on its sound, and rises to its row.
 */
function ruler(
  piece: ReturnType<typeof rulesOf>[number],
  { left, wide, width }: ReturnType<typeof measured>,
  ink: string
): (ms: number, level: number) => void {
  return (ms, level) => {
    const turned = frame.move(ms, piece.turn - 15, piece.turn + 3)
    const up = frame.move(ms, piece.land - 170, piece.land)
    const open = piece.open === undefined ? 1 : lerp(0.3, 1, frame.move(ms, piece.open - 44, piece.open + 6))
    const gather = frame.move(ms, 260, piece.gathered)
    const shrink = frame.move(ms, 260, piece.shrunk)
    const ox = lerp(piece.mx, piece.colX, gather)
    const oy = lerp(piece.my, level + piece.under, gather)
    let d = ''
    for (const [n, point] of piece.points.entries()) {
      const cx = ox + (point.x - piece.mx) * lerp(1, width / wide, shrink)
      const cy = oy + (point.y - piece.my) * (1 - shrink)
      const tx = left + width * (0.5 + open * (n / 15 - 0.5))
      d += `${n ? 'L' : 'M'}${fx(lerp(cx, tx, up))} ${fx(lerp(cy, piece.y, up))}`
    }
    piece.rule.setAttribute('d', d)
    piece.rule.style.stroke = `color-mix(in srgb, ${frame.PAPER} ${fx(100 * turned)}%, ${ink})`
    piece.rule.style.opacity = opacityOf(lerp(piece.ink, 1, turned))
    piece.rule.style.strokeWidth = fx(lerp(2, 1.5, up))
  }
}

/**
 * The sea under the staff draws west into a column on the ledger's footing,
 * then climbs it, a step for each landing sound. Its three still lines, cut
 * into pieces, become the ledger's dividers from the floor up. The staff's
 * numbers stay over the sea and leave with their slide.
 */
export function bar({ defs, from, incoming, layer, outgoing, veil }: Reading): Moment {
  unclipCorner(defs, layer, veil)
  const water = waterOf(from)
  const swell = from.querySelector('.tk-cb-pen')!.parentElement
  const tank = measured()
  const cut = uid('tide')
  const clip = node('rect', {}, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id: cut }, layer))
  const ends = shored(layer)
  const body = node('g', { 'clip-path': `url(#${cut})`, mask: ends.seen }, layer)
  const sea = node('path', {}, body)
  const edge = node('path', { fill: 'none', 'stroke-width': 4 }, body)
  const rules = rulesOf(body, water.drift, tank).map(piece => ruler(piece, tank, water.ink))
  const fill = filler({ clip, edge, ends, sea }, tank, water)
  const numbers = lifted(layer, from)
  const settle = (): void => {
    incoming.style.willChange = ''
    outgoing.style.willChange = ''
  }
  return (ms, next, last) => {
    afterwards(settle)
    // Both slides stand still through the change, so a layer of its own draws each one once
    next.style.willChange = 'transform, opacity'
    last.style.willChange = 'transform, opacity'
    away(swell)
    away(numbers.own)
    const at = ms + frame.LEAD
    const level = fill(at)
    for (const paint of rules) paint(at, level)
    const sink = frame.move(at, 0, 650)
    const rise = frame.move(at, 1350, 2400)
    last.style.opacity = opacityOf(1 - sink)
    last.style.transform = `translateY(${fx(3 * sink)}%)`
    numbers.copy.style.opacity = last.style.opacity
    numbers.copy.style.transform = last.style.transform
    next.style.opacity = opacityOf(rise)
    next.style.transform = rise < 1 ? `translateY(${(1.2 * (1 - rise)).toFixed(2)}%)` : ''
  }
}
