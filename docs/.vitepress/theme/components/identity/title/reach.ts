import { WIDGETS } from '../../../../lib/shared/identity/schemas.ts'
import title       from '../../../../lib/rendered/title.json' with { type: 'json' }

/**
 * How a length's guide is drawn, meaning the side of the title its dimension
 * line stands on, and whether it also shades the span it measures across the
 * monogram, frames the file's box and the word's ink, or outlines the
 * letters after the monogram where the face would set them.
 */
interface Guide {
  side    : Side
  banded? : boolean
  framed? : boolean
  ghost?  : boolean
}

/**
 * Where a guide running across the title stands, meaning the height its
 * dimension line stands at, the height its extension lines start from, and
 * whether its chip sits above the line or beneath it.
 */
export interface Level {
  from   : number
  toward : -1 | 1
  y      : number
}

/**
 * How far past the file's own box the guides reach on each side, in pixels.
 */
interface Pads {
  bottom : number
  left   : number
  right  : number
  top    : number
}

/**
 * One length the title is built from, as `Title.readings` writes it.
 */
export type Reading = (typeof title.readings)[number]

type Side = 'above' | 'beneath' | 'beside' | 'top'

export type Spec = typeof WIDGETS.title

/**
 * How each length's guide is drawn, under the length's key.
 */
export const GUIDES: Readonly<Record<string, Guide>> = {
  a      : { side: 'beneath' },
  e      : { side: 'beneath' },
  face   : { ghost: true, side: 'above' },
  file   : { framed: true, side: 'top' },
  height : { side: 'beside' },
  margin : { framed: true, side: 'top' },
  shift  : { ghost: true, side: 'beneath' },
  span   : { banded: true, side: 'above' },
  wedge  : { side: 'above' }
}
/**
 * The height of the file's own box.
 */
export const HEIGHT = title.view[1]!
/**
 * The width of the file's own box.
 */
export const WIDTH = title.view[0]!
/**
 * How wide a figure's chip stands, in pixels.
 */
export const breadth = (figure: string, { chip }: Spec): number =>
  figure.length * chip.glyph * chip.size + 2 * chip.pad

/**
 * Where a guide running across the title on `side` stands, above or beneath
 * the monogram, or above the file's own box.
 */
export function levelOf(side: Exclude<Side, 'beside'>, scale: number, spec: Spec): Level {
  const { ink, monogram } = title
  const levels            = {
    above   : { from: monogram.y0 - spec.clear * scale, toward: -1, y: monogram.y0 - spec.off * scale },
    beneath : { from: monogram.y1 + spec.clear * scale, toward: 1, y: monogram.y1 + spec.off * scale },
    top     : { from: ink.y0, toward: -1, y: -spec.top * scale }
  } as const
  return levels[side]
}

/**
 * How far past the file's own box the guides reach on each side, in pixels,
 * where one pixel spans `scale` of the file's units. A guide above the
 * monogram or beneath it reaches past the box only as far as the monogram
 * leaves it room to, and the chip of a guide over the file's left edge
 * reaches past it by however much of the chip overhangs that edge.
 */
function padsAt(scale: number, spec: Spec): Pads {
  const { monogram } = title
  const beyond       = spec.tick + spec.gap + spec.chip.height
  const reach        = spec.off + beyond
  const standing     = title.readings.filter(reading => GUIDES[reading.key]!.side === 'beside')
  const lying        = title.readings.filter(reading => GUIDES[reading.key]!.side !== 'beside')
  const widest       = Math.max(0, ...standing.map(({ value }) => breadth(value, spec)))
  const hangs        = lying.map(({ ends: [start = 0, end = 0], value }) =>
    breadth(value, spec) / 2 - (start + end) / 2 / scale)
  return {
    bottom : Math.max(0, reach - (HEIGHT - monogram.y1) / scale) + spec.edge,
    left   : Math.max(spec.left, ...hangs.map(hang => hang + spec.edge)),
    right  : spec.beside + spec.tick + spec.gap + widest + spec.edge,
    top    : Math.max(spec.top + beyond, reach - monogram.y0 / scale) + spec.edge
  }
}

/**
 * How many of the file's units one pixel spans once the title and its guides
 * fill `width` pixels, beside how far the guides reach past the file's box.
 * The guides' reach depends on the scale and the scale on their reach, so
 * each is worked out again from the other a few times over, which settles
 * well inside a pixel.
 */
export function scaled(spec: Spec, width: number): [number, Pads] {
  const fit   = (pads: Pads): number => WIDTH / Math.max(spec.least, width - pads.left - pads.right)
  const scale = [0, 1, 2].reduce(was => fit(padsAt(was, spec)), WIDTH / Math.max(spec.least, width))
  return [scale, padsAt(scale, spec)]
}
