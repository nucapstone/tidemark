import * as svg                                            from '@tidemark/kit/drawing'
import { useElementSize }                                  from '@vueuse/core'
import { tv }                                              from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent, ref } from 'vue'

import file             from '../../../../../assets/title.svg?raw'
import { WIDGETS }      from '../../../../lib/shared/identity/schemas.ts'
import { INKS, swatch } from '../../../../lib/shared/identity/palette.ts'
import title            from '../../../../lib/rendered/title.json' with { type: 'json' }
import {
  GUIDES,
  HEIGHT,
  type Level,
  type Reading,
  type Spec,
  WIDTH,
  breadth,
  levelOf,
  scaled
} from './reach.ts'

/**
 * One attribute of an element as the file writes it.
 */
const ATTRIBUTE = /([\w-]+)="([^"]*)"/gu
/**
 * How a figure stands on its chip, centered on it both ways in whichever of
 * body text's two colors reads on the chip's lead color.
 */
const FIGURED = { 'dominant-baseline': 'central', 'style': { fill: swatch(INKS.toronto) }, 'text-anchor': 'middle' }
/**
 * The parts of the guides, the title drawn to fill its column with the
 * monogram in the lead color and the letters in its haze, each guide and each
 * outline easing in and out as a reader steps through the lengths. A guide's
 * dimension line is drawn in the link color and its extension lines dashed in
 * the quiet one, the outlines after the monogram dashed the same, the frames
 * of the file's box and the word's ink dashed and dotted, a banded span in the
 * tint, and each figure set in the numerals on a chip of the lead color, each
 * line keeping its width however far the drawing is scaled.
 */
const PARTS = tv({
  slots: {
    band      : 'fill-tint',
    chip      : 'fill-toronto',
    dimension : 'pen-link stroke-1.4 unscaled',
    drawing   : 'block h-auto w-full overflow-visible',
    extension : 'pen-quiet stroke-1 dash-guide unscaled',
    figure    : 'font-numerals tabular-nums',
    frame     : 'pen-quiet unscaled',
    ghost     : 'duration-enter motion-safe:transition-opacity',
    ghosted   : 'pen-quiet stroke-1 dash-guide unscaled',
    guide     : 'duration-enter motion-safe:transition-opacity',
    outline   : 'duration-enter motion-safe:transition-opacity'
  },

  variants: {
    back  : { true: { outline: 'opacity-16' } },
    half  : { m: { outline: 'fill-toronto' }, w: { outline: 'fill-toronto-haze' } },
    inked : { false: { frame: 'dash-unknown' }, true: { frame: 'dash-dotted' } },
    on    : { false: { ghost: 'opacity-0', guide: 'opacity-0' }, true: { ghost: 'opacity-100', guide: 'opacity-100' } }
  }
})
/**
 * Every outline element of the name the file draws, the monogram's halves and
 * the letters alike, leaving the water beneath them and the sheet behind.
 */
const PATH = /<path\b(?=[^>]*\bclass="[mw]")([^>]*)\/>/gu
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
 * A figure on its chip, centered on a place in the file, at the size the page
 * shows it whatever the drawing's scale.
 */
function chipped([x, y]: svg.Point, figure: string, scale: number, spec: Spec): VNode {
  const wide = breadth(figure, spec) * scale
  const tall = spec.chip.height * scale
  return (
    <g>
      <rect
        class={PARTS().chip()}
        height={svg.fmt(tall)}
        rx={svg.fmt(spec.chip.round * scale)}
        width={svg.fmt(wide)}
        x={svg.fmt(x - wide / 2)}
        y={svg.fmt(y - tall / 2)}
      />
      <text
        class={PARTS().figure()}
        {...FIGURED}
        font-size={svg.fmt(spec.chip.size * scale)}
        x={svg.fmt(x)}
        y={svg.fmt(y)}
      >
        {figure}
      </text>
    </g>
  )
}

/**
 * The title `width` pixels wide with every length's guide on it, the guide of
 * `reading` shown and the outlines it is not read off set back.
 */
function drawing(reading: Reading, width: number, spec: Spec = WIDGETS.title): VNode {
  const [scale, { bottom, left, right, top }] = scaled(spec, width)
  const box = [-left * scale, -top * scale, WIDTH + (left + right) * scale, HEIGHT + (top + bottom) * scale]
  return (
    <svg
      aria-label='The title, with the length picked drawn on it'
      class={PARTS().drawing()}
      role='img'
      viewBox={box.map(svg.fmt).join(' ')}
    >
      <g class={PARTS({ on: GUIDES[reading.key]!.ghost === true }).ghost()} transform={`translate(${svg.fmt(title.shift)} 0)`}>
        {ghosted()}
      </g>
      <g>
        {OUTLINES.map((outline, at) => (
          <path {...outline} class={PARTS({ back: !reading.outlines.includes(at), half: outline.class as 'm' | 'w' }).outline()} />
        ))}
      </g>
      <g>{title.readings.map(each => guided(each, each.key === reading.key, scale, spec))}</g>
    </svg>
  )
}

/**
 * The file's own box and the box the word's ink fills inside its margin.
 */
function framed(): VNode[] {
  const { ink } = title
  return [
    <rect class={PARTS({ inked: false }).frame()} height={HEIGHT} width={WIDTH} />,
    <rect
      class={PARTS({ inked: true }).frame()}
      height={svg.fmt(ink.tall)}
      width={svg.fmt(ink.wide)}
      x={svg.fmt(ink.x0)}
      y={svg.fmt(ink.y0)}
    />
  ]
}

/**
 * The letters after the monogram, outlined where the face would set them.
 */
function ghosted(): VNode[] {
  return OUTLINES.flatMap((outline, at) => title.parts[at] === 'after'
    ? [<path class={PARTS().ghosted()} d={outline.d} transform={outline.transform} />]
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
  return (
    <g class={PARTS({ on }).guide()} data-key={reading.key}>
      {guide.framed ? framed() : null}
      {guide.banded
        ? <rect
            class={PARTS().band()}
            height={svg.fmt(monogram.tall)}
            width={svg.fmt(end - start)}
            x={svg.fmt(start)}
            y={svg.fmt(monogram.y0)}
          />
        : null}
      {guide.side === 'beside'
        ? beside(reading, scale, spec)
        : across(reading, levelOf(guide.side, scale, spec), scale, spec)}
    </g>
  )
}

/**
 * A guide's dimension lines or its extension lines, as one path.
 */
const ruled = (kind: 'dimension' | 'extension', lines: readonly string[]): VNode =>
  <path class={PARTS()[kind]()} d={lines.join(' ')} />

/**
 * The title with the guide of every length it is built from drawn on it, the
 * guide of `reading` lit and the outlines that length is not read off set back.
 * Each guide is a dimension line between the two places the length runs
 * between, ticked at either end, with extension lines reaching out to it from
 * the title and its figure on a chip of the lead color. The drawing fills its
 * column, and its guides and their figures keep one size on the page whatever
 * the column's width.
 */
export const Guides = defineComponent({
  name  : 'Guides',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    const stage     = ref<HTMLElement>()
    const { width } = useElementSize(stage)
    return () => (
      <div ref={stage}>
        {drawing(props.reading, width.value || WIDGETS.title.width)}
      </div>
    )
  }
})
