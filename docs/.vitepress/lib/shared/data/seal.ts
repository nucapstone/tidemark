import * as svg from '@tidemark/kit/drawing'

import type { Sealed } from '../site/content-schemas.ts'

/**
 * One line of a seal's rim, its capitals set along a circle `radius` about the
 * middle, centered at the top where it runs `over` and at the foot where it
 * runs under, each letter's middle `step` radians from the last.
 */
export interface Arc {
  first  : number
  length : number
  over   : boolean
  radius : number
  start  : number
  step   : number
  text   : string
}

type Part = (typeof PARTS)[number]

/**
 * How each part of a seal is painted, as the attributes it takes.
 */
export type Paint = Readonly<Record<Part, svg.Attributes>>

/**
 * Where each part of a seal stands on its square `size` across: the edge, the
 * hairline inside it, and the core, each at its own radius, the line over the
 * top `over` from the middle, letters `letters.size` tall advancing
 * `letters.advance` of it, each capital `letters.cap` of it tall, the dots
 * `dot.radius` out and `dot.size` in radius, the drawing at the middle cut to
 * a circle `cut` from the middle, and each ring and the drawing's pen `pens`
 * wide.
 */
export interface Rim {
  core    : number
  cut     : number
  dot     : { radius: number, size: number }
  edge    : number
  hair    : number
  letters : { advance: number, cap: number, size: number }
  over    : number
  pens    : { core: number, drawing: number, edge: number, hair: number }
  size    : number
}

/**
 * One stroke of the drawing at a seal's middle, its path about the middle in
 * one part's paint, cut to the core's circle where it is `cut`, and `width`
 * across where it is finer than the drawing's pen.
 */
interface Stroke {
  d      : string
  part   : Part
  cut?   : boolean
  width? : number
}

/**
 * OpenStreetMap's coastline, running from the core's top edge out round a
 * peninsula, in to a bay, and down to the core's bottom edge.
 */
const COAST = 'M-8 -30 C-6 -20 -2 -16 4 -14 C9 -12 8 -6 2 -5 C-5 -4 -9 0 -8 5 '
            + 'C-7 10 0 10 3 14 C5 18 2 24 -2 30'
/**
 * The parts a seal paints, its rings, its lettering with the dots between its
 * lines, and the pen lines, the solid marks, the tinted ground, and the fine
 * sea surface of the drawing at its middle.
 */
const PARTS = ['core', 'edge', 'hair', 'land', 'line', 'rim', 'solid', 'surface'] as const
/**
 * The seafloor in GMRT's drawing, a profile across two seamounts, the taller
 * one to the left, rising from a flat plain to the core's edges.
 */
const RIDGE = 'M-30 10 H-14 Q-6 9 -4 -6 Q-2 7 3 5 Q6 4 8 -1 Q10 8 17 10 H30'
/**
 * What stands between the producers and the year, and between the lines.
 */
const SEPARATOR = ' · '
/**
 * The seal every source's badge is struck as, on a square 96 across.
 */
export const RIM: Rim = {
  core    : 27,
  cut     : 26.4,
  dot     : { radius: 37.7, size: 1 },
  edge    : 46,
  hair    : 43.2,
  letters : { advance: 0.6, cap: 0.73, size: 7.4 },
  over    : 35,
  pens    : { core: 1.1, drawing: 1.5, edge: 1.5, hair: 0.75 },
  size    : 96
}
/**
 * The drawing at the middle of each source's seal, in pen lines showing what
 * the data are: three swells for AVISO's sea surface heights, a peninsula, a
 * bay, and two islands for OpenStreetMap's coastline, a profile of two
 * seamounts under the sea surface for GMRT's relief, and a ruled table for
 * Statistics Canada's boundary records.
 */
const DRAWINGS: Readonly<Record<string, readonly Stroke[]>> = {
  aviso2024: [
    { d: 'M-14 -4 q3.5 -5 7 0 t7 0 t7 0 t7 0', part: 'line' },
    { d: 'M-14 3 q3.5 -5 7 0 t7 0 t7 0 t7 0', part: 'line' },
    { d: 'M-10.5 10 q3.5 -5 7 0 t7 0 t7 0', part: 'line' }
  ],
  osm2026: [
    { cut: true, d: `${COAST} L-30 30 L-30 -30 Z`, part: 'land' },
    { cut: true, d: COAST, part: 'line' },
    {
      d    : 'M10.5 -9 c2.6 -1.4 5.6 -0.4 5.8 2.2 c0.2 2.4 -2.4 4.2 -4.8 3.4 '
           + 'c-2.2 -0.6 -3.2 -4.2 -1 -5.6 z',
      part : 'solid'
    },
    {
      d    : 'M11 5.5 c1.6 -0.8 3.4 0 3.4 1.6 c0 1.6 -1.8 2.4 -3.2 1.8 c-1.2 -0.6 -1.4 -2.6 -0.2 -3.4 z',
      part : 'solid'
    }
  ],
  ryan2009: [
    { cut: true, d: 'M-30 -12 H30', part: 'surface', width: 1 },
    { cut: true, d: `${RIDGE} V30 H-30 Z`, part: 'land' },
    { cut: true, d: RIDGE, part: 'line' }
  ],
  statcan2021: [
    {
      d    : 'M-10.5 -8 H10.5 A1.5 1.5 0 0 1 12 -6.5 V6.5 A1.5 1.5 0 0 1 10.5 8 '
           + 'H-10.5 A1.5 1.5 0 0 1 -12 6.5 V-6.5 A1.5 1.5 0 0 1 -10.5 -8 Z',
      part : 'line'
    },
    { d: 'M-12 -3 H12 M-12 0.7 H12 M-12 4.3 H12 M-4 -8 V8', part: 'line' }
  ]
}

/**
 * The drawing at the middle of `source`'s seal, each stroke in its part's
 * paint and each one `cut` clipped to the core's circle, written under `id`.
 */
function drawing(source: Sealed, id: string, paint: Paint, rim: Rim): string {
  const strokes = DRAWINGS[source.key] ?? []
  const clip    = `${id}-cut`
  return svg.el('g', { 'stroke-width': rim.pens.drawing }, [
    svg.el('clipPath', { id: clip }, [svg.circle([0, 0], rim.cut)]),
    ...strokes.map(({ cut = false, d, part, width }) => svg.el('path', {
      ...paint[part],
      ...cut ? { 'clip-path': `url(#${clip})` } : {},
      ...width ? { 'stroke-width': width } : {},
      d
    }))
  ])
}

/**
 * The two lines of `source`'s rim, the producers and the year over the top and
 * the license along the foot, each in capitals. Both lines, with a separator
 * after each, are spread evenly round one circle, so every letter and both
 * gaps keep one spacing. The foot's line stands a capital's height farther
 * out, so the letters of both lines fill one band of the rim.
 */
export function arcs(source: Sealed, rim: Rim = RIM): readonly [over: Arc, under: Arc] {
  const top     = `${source.over}${SEPARATOR}${source.year}`.toUpperCase()
  const foot    = source.under.toUpperCase()
  const step    = svg.TAU / (top.length + foot.length + 2 * SEPARATOR.length)
  const advance = rim.letters.size * rim.letters.advance
  const arc     = (text: string, over: boolean): Arc => {
    const radius = over ? rim.over : rim.over + rim.letters.size * rim.letters.cap
    const length = (text.length - 1) * step * radius + advance
    const start  = Math.PI * radius - length / 2
    return { first: (start + advance / 2) / radius - Math.PI, length, over, radius, start, step, text }
  }
  return [arc(top, true), arc(foot, false)]
}

/**
 * Where the two dots between a seal's lines stand about its middle, each
 * midway along a gap.
 */
export function dots([over, under]: readonly [Arc, Arc], rim: Rim = RIM): readonly [svg.Point, svg.Point] {
  const gap    = Math.PI + (under.length / under.radius - over.length / over.radius) / 4
  const [x, y] = svg.polar([0, 0], rim.dot.radius, gap / svg.DEGREE)
  return [[x, y], [-x, y]]
}

/**
 * Draws `source`'s seal: an edge and a hairline, the core with its drawing at
 * the middle, and the rim's two lines with a dot in each gap between them,
 * each part in `paint` and its paths written under `id`. `lettering` writes
 * each line, along a path as a page sets it or in outlines for a file that
 * loads no face.
 */
export function seal(
  source    : Sealed,
  id        : string,
  paint     : Paint,
  lettering : (arc: Arc, path: string) => string,
  rim       : Rim = RIM
): string {
  const middle = rim.size / 2
  const lines  = arcs(source, rim)
  return svg.el('g', {
    'stroke-linecap'  : 'round',
    'stroke-linejoin' : 'round',
    'transform'       : `translate(${middle} ${middle})`
  }, [
    svg.circle([0, 0], rim.edge, { ...paint.edge, 'stroke-width': rim.pens.edge }),
    svg.circle([0, 0], rim.hair, { ...paint.hair, 'stroke-width': svg.fixed(rim.pens.hair, 2) }),
    svg.circle([0, 0], rim.core, { ...paint.core, 'stroke-width': rim.pens.core }),
    drawing(source, id, paint, rim),
    svg.el('g', paint.rim, [
      ...lines.map(arc => lettering(arc, `${id}-${arc.over ? 'over' : 'under'}`)),
      ...dots(lines, rim).map(at => svg.circle(at, rim.dot.size))
    ])
  ])
}

/**
 * Writes one line of a rim as a page sets it, along a circle about the middle
 * drawn once round under `path`, from the foot clockwise for the line over the
 * top and from the top the other way for the line along the foot, so both
 * read upright.
 */
export function stamped({ length, over, radius, start, text }: Arc, path: string, rim: Rim = RIM): string {
  const sign  = over ? 1 : -1
  const r     = svg.fmt(radius)
  const round = (across: number): string => `a${r} ${r} 0 1 ${over ? 1 : 0} 0 ${svg.fmt(across)}`
  const d     = `M${svg.xy([0, sign * radius])} ${round(-2 * sign * radius)} ${round(2 * sign * radius)}`
  return [
    svg.el('path', { d, fill: 'none', id: path }),
    svg.el('text', { 'font-size': rim.letters.size }, [svg.el('textPath', {
      href         : `#${path}`,
      lengthAdjust : 'spacing',
      startOffset  : start,
      textLength   : length
    }, [svg.escape(text)])])
  ].join('')
}
