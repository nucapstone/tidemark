import { written }        from '@tidemark/kit/controls'
import { flag, fmt, xy }  from '@tidemark/kit/drawing'
import { useSettled }     from '@tidemark/kit/motion'
import { useElementSize } from '@vueuse/core'
import { tv }             from 'tailwind-variants/lite'
import { type Ref, type VNode, computed, defineComponent, ref } from 'vue'

import { contrast } from '../../../../lib/shared/identity/color.ts'
import * as palette from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }  from '../../../../lib/shared/identity/schemas.ts'
import { type Drawn, type Line, aimed, lineOf, pixel, rampStepOf, rise } from './plot.ts'

/**
 * What a drawing of the curve reads beyond its size, meaning the color whose
 * ramp steps it draws, the ramp step under the pointer, and what a point calls
 * once a reader picks it.
 */
interface Painted {
  color : palette.DeclaredName
  hot   : Ref<palette.PaletteName | undefined>
  pick  : (token: palette.PaletteName) => void
}

/**
 * The parts of the curve, drawn in the plot's own pixels on the sunken
 * ground, its guides dashed at the ratios WCAG asks of a mark and of text, and
 * one line for each scheme in the ink that scheme sets words in against the
 * other, the light one dashed, each named by a key whose words keep a halo of
 * the plot's ground, so a line crossing beneath them never cuts them. A point
 * eases into a new ramp step's color, and the ramp step picked is ringed in
 * the ink.
 */
const PARTS = tv({
  slots: {
    drawing : 'block w-full overflow-visible',
    guide   : 'stroke-quiet stroke-1.2 dash-unknown',
    halo    : 'pointer-events-none pen-ink stroke-1.5',
    key     : '',
    line    : 'fill-none stroke-current stroke-1.4 opacity-60',
    named   : 'fill-current stroke-sunken stroke-4 font-numerals text-9.5 tracking-0.1 uppercase',
    plot    : 'fill-sunken',
    point   : 'cursor-pointer stroke-1.5 motion-safe:transition-colors motion-safe:duration-settle',
    rule    : 'stroke-current stroke-1.6',
    said    : 'fill-quiet font-numerals text-9.5 tracking-0.1 uppercase',
    tick    : 'fill-quiet font-numerals text-13'
  },

  variants: {
    scheme: {
      dark  : { key: 'text-ink', line: 'text-ink' },
      light : { key: 'text-quiet', line: 'text-quiet dash-light', rule: 'dash-light' }
    }
  }
})

/**
 * The whole curve at `width`, meaning its frame, a line and its points for each
 * scheme, the rings round the ramp step picked, and the name of each line.
 */
function drawing(glided: readonly number[], painted: Painted, width: number): VNode[] {
  const lines = palette.SCHEMES.map((_, at) => lineOf(at, glided, width))
  return [
    ...frame(width),
    ...palette.SCHEMES.map((scheme, at) => (
      <polyline
        class={PARTS({ scheme }).line()}
        data-line={scheme}
        points={lines[at]!.points.map(point => `${fmt(point.x)},${fmt(point.y)}`).join(' ')}
      />
    )),
    ...palette.SCHEMES.flatMap((scheme, at) => points(lines[at]!, painted, scheme)),
    ...lines.map(({ halo }) => (
      <circle class={PARTS().halo()} cx={fmt(halo.x)} cy={fmt(halo.y)} data-halo='' r={fmt(halo.r)} />
    )),
    ...palette.SCHEMES.map((scheme, at) =>
      key(lines[at]!.points.at(-1)!, lines[1 - at]!.points.at(-1)!, scheme, width))
  ]
}

/**
 * The frame the lines stand in, meaning the plot's ground, the ratio WCAG asks
 * of a mark and of text each ruled across it, the ratios up its side, and its
 * two ends of lightness along its foot.
 */
function frame(width: number): VNode[] {
  const { gap, height, inset, round, ticks } = WIDGETS.palette.curve
  const right                                = width - inset.right
  return [
    <rect
      class={PARTS().plot()}
      height={height - inset.top - inset.bottom}
      rx={round}
      width={right - inset.left}
      x={inset.left}
      y={inset.top}
    />,
    ...Object.entries(palette.CONTRASTS).flatMap(([kind, ratio]) => guide(kind, ratio, width)),
    ...ticks.map(ratio => (
      <text
        class={PARTS().tick()}
        dominant-baseline='central'
        text-anchor='end'
        x={inset.left - gap}
        y={fmt(pixel(0, rise(ratio), width).y)}
      >
        {String(ratio)}
      </text>
    )),
    <text class={PARTS().said()} data-said='' x={inset.left} y={height - gap}>Dark</text>,
    <text class={PARTS().said()} data-said='' text-anchor='end' x={right} y={height - gap}>Light</text>
  ]
}

/**
 * The ratio WCAG asks of one kind of role, ruled across the plot on a half
 * pixel, so the hairline fills one row of pixels, beside the ratio and the
 * kind it is asked of.
 */
function guide(kind: string, ratio: number, width: number): VNode[] {
  const { gap, inset } = WIDGETS.palette.curve
  const right          = width - inset.right
  const y              = pixel(0, rise(ratio), width).y
  return [
    <line
      class={PARTS().guide()}
      data-guide=''
      x1={inset.left}
      x2={fmt(right)}
      y1={fmt(y + 0.5)}
      y2={fmt(y + 0.5)}
    />,
    <text class={PARTS().said()} data-said='' text-anchor='end' x={fmt(right - gap)} y={fmt(y - gap)}>
      {`${ratio}:1 ${kind}`}
    </text>
  ]
}

/**
 * The name of the line a scheme draws, set past its last point, or where the
 * plot leaves no room there, before that point and clear of the other line's.
 */
function key(end: Drawn, peer: Drawn, scheme: palette.Scheme, width: number): VNode {
  const { gap, inset, key: placing } = WIDGETS.palette.curve
  const above                        = end.y < peer.y || end.y === peer.y && scheme === palette.SCHEMES[0]
  const [x, y]                       = width - inset.right - end.x > placing.room
    ? [end.x + placing.gap, end.y]
    : [end.x - placing.back, end.y + (above ? -placing.rise : placing.rise)]
  const parts                        = PARTS({ scheme })
  return (
    <g class={parts.key()} data-key={scheme} transform={`translate(${xy([x, y])})`}>
      <line class={parts.rule()} x1={0} x2={placing.line} y1={0} y2={0} />
      <text
        class={parts.named()}
        dominant-baseline='central'
        paint-order='stroke'
        stroke-linejoin='round'
        x={placing.line + gap}
        y={0}
      >
        {`On ${scheme}`}
      </text>
    </g>
  )
}

/**
 * The points one scheme draws, each filled in its ramp step's color and ringed
 * in the scheme's own page, which a reader points at to light and picks.
 */
function points(line: Line, painted: Painted, scheme: palette.Scheme): VNode[] {
  const ladder = palette.LADDERS[painted.color]
  return line.points.map((point, slot) => {
    const token = rampStepOf(ladder, slot)
    return (
      <circle
        class={PARTS().point()}
        cx={fmt(point.x)}
        cy={fmt(point.y)}
        data-hot={flag(token === painted.hot.value)}
        data-point={slot}
        key={`${scheme}-${slot}`}
        onClick={() => { painted.pick(token) }}
        onPointerenter={() => { painted.hot.value = token }}
        onPointerleave={() => { painted.hot.value = undefined }}
        r={token === painted.hot.value ? WIDGETS.palette.curve.hot : fmt(point.r)}
        style={{
          fill          : palette.swatch(token),
          pointerEvents : slot < ladder.length ? 'auto' : 'none',
          stroke        : palette.swatch(palette.ROLES.page[scheme])
        }}
      >
        <title>{said(scheme, token)}</title>
      </circle>
    )
  })
}

/**
 * What a point says of its ramp step under the pointer, meaning its contrast on
 * the scheme's page and whether that is enough for words, for a mark, or
 * neither.
 */
function said(scheme: palette.Scheme, token: palette.PaletteName): string {
  const reading = contrast(palette.PALETTE[token], palette.shadeOf('page', scheme))
  const reaches = reading.text ? 'enough for words' : reading.mark ? 'enough for a mark' : 'short of a mark'
  return `${palette.NAMES[token]} on the ${scheme} page, ${written(reading.ratio)}, ${reaches}`
}

/**
 * The curve a color's ramp steps draw, each plotted by its lightness against
 * its contrast on each scheme's page, one line a scheme, drawn in whole pixels
 * at the width the page gives it. A new color's points slide from the last
 * color's places to their own, a point past either ladder's end growing out of
 * or shrinking into the last one, and the ring round the ramp step picked
 * slides with them, all of which land at once for a reader who prefers reduced
 * motion. A reader picks a ramp step by its point, which the curve writes back
 * as `update:step`.
 */
export const ContrastCurve = defineComponent({
  emits : ['update:step'],
  name  : 'ContrastCurve',
  props : { color: { required: true, type: String }, step: { required: true, type: String } },

  setup(props, { emit }) {
    const plate     = ref<HTMLElement>()
    const hot       = ref<palette.PaletteName>()
    const { width } = useElementSize(plate, { height: 0, width: 0 }, { box: 'border-box' })
    const color     = computed(() => props.color as palette.DeclaredName)
    const glided    = useSettled(() => aimed(color.value, props.step as palette.PaletteName))
    const pick = (token: palette.PaletteName): void => { emit('update:step', token) }

    return () => {
      const wide = Math.round(width.value)
      return (
        <div data-curve='' ref={plate}>
          <svg
            aria-label={`The contrast each ramp step of ${palette.NAMES[color.value]} keeps on the light page `
                         + 'and on the dark one'}
            class={PARTS().drawing()}
            height={WIDGETS.palette.curve.height}
            role='img'
            viewBox={`0 0 ${wide} ${WIDGETS.palette.curve.height}`}
          >
            {wide > 0 ? drawing(glided.value, { color: color.value, hot: hot, pick: pick }, wide) : []}
          </svg>
        </div>
      )
    }
  }
})
