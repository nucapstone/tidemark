import file from '../../../../../assets/title.svg?raw'

import { useElementSize }                                  from '@vueuse/core'
import { type VNode, defineComponent, h, mergeProps, ref } from 'vue'

import { WIDGETS }      from '../../../../lib/shared/identity/schemas.ts'
import { INKS, swatch } from '../../../../lib/shared/identity/palette.ts'
import * as svg         from '../../../../lib/shared/drawing/svg.ts'
import title            from '../../../../lib/rendered/title.json' with { type: 'json' }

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
interface Level {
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
type Reading = (typeof title.readings)[number]

type Side = 'above' | 'beneath' | 'beside' | 'top'

type Spec = typeof WIDGETS.title

/**
 * One attribute of an element as the file writes it.
 */
const ATTRIBUTE = /([\w-]+)="([^"]*)"/gu
/**
 * The chip each figure sits on, in the lead color, and whichever of body
 * text's two colors reads on it.
 */
const CHIPPED = { '--tm-title-chip': swatch('toronto'), '--tm-title-chip-ink': swatch(INKS.toronto) }
/**
 * How each length's guide is drawn, under the length's key.
 */
const GUIDES: Readonly<Record<string, Guide>> = {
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
const HEIGHT = title.view[1]!
/**
 * Every outline element of the name the file draws, the monogram's halves and
 * the letters alike, leaving the water beneath them and the sheet behind.
 */
const PATH = /<path\b(?=[^>]*\bclass="[mw]")([^>]*)\/>/gu
/**
 * The width of the file's own box.
 */
const WIDTH = title.view[0]!
/**
 * Every outline the file draws, as the attributes its element carries, in
 * the order the file draws them.
 */
const OUTLINES = [...file.matchAll(PATH)].map(([, written = '']) => Object.fromEntries(
  [...written.matchAll(ATTRIBUTE)].map(([, name = '', value = '']) => [name, value])))

/**
 * A guide's dimension line and its extension lines running across the title
 * at `level`, with its figure on a chip past the line.
 */
function across(reading: Reading, level: Level, scale: number, spec: Spec): VNode[] {
  const [start = 0, end = 0] = reading.ends
  const { from, toward, y }  = level
  const inside               = reading.ends.filter(x => x > 0 && x < WIDTH)
  const lift                 = (spec.tick + spec.gap + spec.chip.height / 2) * scale
  const tick                 = spec.tick * scale
  return [
    ruled('extension', inside.map(x => svg.plumb(x, from, y + toward * spec.past * scale))),
    ruled('dimension', [svg.level(y, start, end), svg.ticks(reading.ends, y - tick, 2 * tick)]),
    chipped([(start + end) / 2, y + toward * lift], reading.value, scale, spec)
  ]
}

/**
 * A guide's dimension line and its extension lines standing beside the file,
 * down the height it measures, with its figure on a chip past the line.
 */
function beside(reading: Reading, scale: number, spec: Spec): VNode[] {
  const [start = 0, end = 0] = reading.ends
  const x                    = WIDTH + spec.beside * scale
  const chip                 = x + (spec.tick + spec.gap + breadth(reading.value, spec) / 2) * scale
  const from                 = title.monogram.x1 + spec.clear * scale
  const tick                 = spec.tick * scale
  return [
    ruled('extension', reading.ends.map(y => svg.level(y, from, x + spec.past * scale))),
    ruled('dimension', [svg.plumb(x, start, end), svg.ticks(reading.ends, x - tick, 2 * tick, false)]),
    chipped([chip, (start + end) / 2], reading.value, scale, spec)
  ]
}

/**
 * How wide a figure's chip stands, in pixels.
 */
const breadth = (figure: string, { chip }: Spec): number =>
  figure.length * chip.glyph * chip.size + 2 * chip.pad

/**
 * A figure on its chip, centered on a place in the file, at the size the page
 * shows it whatever the drawing's scale.
 */
function chipped([x, y]: svg.Point, figure: string, scale: number, spec: Spec): VNode {
  const wide = breadth(figure, spec) * scale
  const tall = spec.chip.height * scale
  return h('g', { class: 'tm-title-chip' }, [
    h('rect', svg.formatted({ height: tall, rx: spec.chip.round * scale, width: wide, x: x - wide / 2, y: y - tall / 2 })),
    h('text', svg.formatted({ 'font-size': spec.chip.size * scale, x, y }), figure)
  ])
}

/**
 * The title `width` pixels wide with every length's guide on it, the guide of
 * `reading` shown and the outlines it is not read off set back.
 */
function drawing(reading: Reading, width: number, spec: Spec = WIDGETS.title): VNode {
  const [scale, { bottom, left, right, top }] = scaled(spec, width)
  const box = [-left * scale, -top * scale, WIDTH + (left + right) * scale, HEIGHT + (top + bottom) * scale]
  return h('svg', {
    'aria-label' : 'The title, with the length picked drawn on it',
    'class'      : 'tm-title-drawing',
    'role'       : 'img',
    'viewBox'    : box.map(svg.fmt).join(' ')
  }, [
    h('g', {
      class     : ['tm-title-ghost', { 'tm-title-on': GUIDES[reading.key]!.ghost }],
      transform : `translate(${svg.fmt(title.shift)} 0)`
    }, ghosted()),
    h('g', { class: 'tm-title-word' }, OUTLINES.map((outline, at) => h('path', mergeProps(outline, {
      class: { 'tm-title-back': !reading.outlines.includes(at) }
    })))),
    h('g', null, title.readings.map(each => guided(each, each.key === reading.key, scale, spec)))
  ])
}

/**
 * The file's own box and the box the word's ink fills inside its margin.
 */
function framed(): VNode[] {
  const { ink } = title
  return [
    h('rect', { class: 'tm-title-frame', height: HEIGHT, width: WIDTH }),
    h('rect', {
      class  : 'tm-title-frame tm-title-inked',
      height : ink.tall,
      width  : ink.wide,
      x      : ink.x0,
      y      : ink.y0
    })
  ]
}

/**
 * The letters after the monogram, outlined where the face would set them.
 */
function ghosted(): VNode[] {
  return OUTLINES.flatMap((outline, at) => title.parts[at] === 'after'
    ? [h('path', { d: outline.d, transform: outline.transform })]
    : [])
}

/**
 * One length's guide, lit where it is the length picked, where a banded guide
 * shades the span it measures across the monogram's height.
 */
function guided(reading: Reading, on: boolean, scale: number, spec: Spec): VNode {
  const guide                = GUIDES[reading.key]!
  const [start = 0, end = 0] = reading.ends
  const { monogram }         = title
  return h('g', { 'class': ['tm-title-guide', { 'tm-title-on': on }], 'data-key': reading.key }, [
    guide.framed ? framed() : null,
    guide.banded ? h('rect', {
      class  : 'tm-title-band',
      height : monogram.tall,
      width  : end - start,
      x      : start,
      y      : monogram.y0
    }) : null,
    guide.side === 'beside'
      ? beside(reading, scale, spec)
      : across(reading, levelOf(guide.side, scale, spec), scale, spec)
  ])
}

/**
 * Where a guide running across the title on `side` stands, above or beneath
 * the monogram, or above the file's own box.
 */
function levelOf(side: Exclude<Side, 'beside'>, scale: number, spec: Spec): Level {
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
 * A guide's dimension lines or its extension lines, as one path.
 */
const ruled = (kind: 'dimension' | 'extension', lines: readonly string[]): VNode =>
  h('path', { class: `tm-title-${kind}`, d: lines.join(' ') })

/**
 * How many of the file's units one pixel spans once the title and its guides
 * fill `width` pixels, beside how far the guides reach past the file's box.
 * The guides' reach depends on the scale and the scale on their reach, so
 * each is worked out again from the other a few times over, which settles
 * well inside a pixel.
 */
function scaled(spec: Spec, width: number): [number, Pads] {
  const fit   = (pads: Pads): number => WIDTH / Math.max(spec.least, width - pads.left - pads.right)
  const scale = [0, 1, 2].reduce(was => fit(padsAt(was, spec)), WIDTH / Math.max(spec.least, width))
  return [scale, padsAt(scale, spec)]
}

/**
 * The title with the guide of every length it is built from drawn on it, the
 * guide of the length `picked` lit and the outlines that length is not read
 * off set back. Each guide is a dimension line between the two places the
 * length runs between, ticked at either end, with extension lines reaching
 * out to it from the title and its figure on a chip of the lead color. The
 * drawing fills its column, and its guides and their figures keep one size
 * on the page whatever the column's width.
 */
export const Guides = defineComponent({
  name  : 'Guides',
  props : { picked: { required: true, type: String } },

  setup(props) {
    const stage     = ref<HTMLElement>()
    const { width } = useElementSize(stage)
    return () => h('div', { class: 'tm-guides', ref: stage, style: CHIPPED }, [
      drawing(title.readings.find(reading => reading.key === props.picked)!, width.value || WIDGETS.title.width)
    ])
  }
})
