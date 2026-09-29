import { useElementSize, usePreferredReducedMotion, useTransition } from '@vueuse/core'
import { type Ref, type VNode, computed, defineComponent, h, ref }  from 'vue'

import { contrast, lightness } from '../../lib/shared/color.ts'
import { WIDGETS }             from '../../lib/shared/identity-schemas.ts'
import * as palette            from '../../lib/shared/palette.ts'
import { range }               from '../../lib/shared/svg.ts'
import { CURVE, DURATIONS }    from '../../lib/shared/timing.ts'
import { WIDEST, written }     from '../meter.ts'

/**
 * One point where the curve draws it, in the plot's own pixels, beside how
 * wide a circle it is drawn as.
 */
interface Drawn {
  r : number
  x : number
  y : number
}

/**
 * What the curve draws for one scheme, meaning a point per slot, where every
 * slot past the end of the color's ladder repeats the last ramp step's place
 * with no circle, and the ring round the ramp step picked.
 */
interface Line {
  halo   : Drawn
  points : readonly Drawn[]
}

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
 * The most colors any one ladder holds, a declared color beside its ramp steps,
 * which is how many points each line keeps, so a line glides from one color's
 * ladder to another's point by point.
 */
const SLOTS = Math.max(...Object.values(palette.LADDERS).map(ladder => ladder.length))
/**
 * How many numbers one scheme's line glides, three for each point and two for
 * the ring.
 */
const SPAN  = SLOTS * 3 + 2

/**
 * Every number the curve glides from one pick to the next, meaning for each
 * scheme in turn each slot's place across and up and how much of its circle
 * shows, then the ring's place across and up.
 */
function aimed(color: palette.DeclaredName, step: palette.PaletteName): number[] {
  const ladder = palette.LADDERS[color]
  return palette.SCHEMES.flatMap(scheme => range(0, SLOTS - 1, 1)
    .flatMap(slot => placed(scheme, rampStepOf(ladder, slot)).concat(slot < ladder.length ? 1 : 0))
    .concat(placed(scheme, step)))
}

/**
 * The whole curve at `width`, meaning its frame, a line and its points for each
 * scheme, the rings round the ramp step picked, and the name of each line.
 */
function drawing(glided: readonly number[], painted: Painted, width: number): VNode[] {
  const lines = palette.SCHEMES.map((_, at) => lineOf(at, glided, width))
  return [
    ...frame(width),
    ...palette.SCHEMES.map((scheme, at) => h('polyline', {
      class  : ['tm-curve-line', `tm-curve-on-${scheme}`],
      points : lines[at]!.points.map(point => `${point.x},${point.y}`).join(' ')
    })),
    ...palette.SCHEMES.flatMap((scheme, at) => points(lines[at]!, painted, scheme)),
    ...lines.map(({ halo }) => h('circle', { class: 'tm-curve-halo', cx: halo.x, cy: halo.y, r: halo.r })),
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
  const { gap, height, inset, ticks } = WIDGETS.palette.curve
  const right                         = width - inset.right
  return [
    h('rect', {
      class  : 'tm-curve-plot',
      height : height - inset.top - inset.bottom,
      width  : right - inset.left,
      x      : inset.left,
      y      : inset.top
    }),
    ...Object.entries(palette.CONTRASTS).flatMap(([kind, ratio]) => guide(kind, ratio, width)),
    ...ticks.map(ratio => h('text', {
      class         : 'tm-curve-tick',
      'text-anchor' : 'end',
      x             : inset.left - gap,
      y             : pixel(0, rise(ratio), width).y
    }, String(ratio))),
    h('text', { class: 'tm-curve-said', x: inset.left, y: height - gap }, 'Dark'),
    h('text', { class: 'tm-curve-said', 'text-anchor': 'end', x: right, y: height - gap }, 'Light')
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
    h('line', { class: 'tm-curve-guide', x1: inset.left, x2: right, y1: y + 0.5, y2: y + 0.5 }),
    h('text', {
      class         : 'tm-curve-said',
      'text-anchor' : 'end',
      x             : right - gap,
      y             : y - gap
    }, `${ratio}:1 ${kind}`)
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
  return h('g', { class: ['tm-curve-key', `tm-curve-on-${scheme}`], transform: `translate(${x} ${y})` }, [
    h('line', { x1: 0, x2: placing.line, y1: 0, y2: 0 }),
    h('text', { x: placing.line + gap, y: 0 }, `On ${scheme}`)
  ])
}

/**
 * What the curve draws for the scheme at `at` in the order `SCHEMES` holds
 * them, read out of the numbers it glides and set in the plot's pixels.
 */
function lineOf(at: number, glided: readonly number[], width: number): Line {
  const from    = at * SPAN
  const drawnAt = (index: number, r: number): Drawn =>
    Object.assign(pixel(glided[from + index]!, glided[from + index + 1]!, width), { r: r })
  return {
    halo   : drawnAt(SLOTS * 3, WIDGETS.palette.curve.halo),
    points : range(0, SLOTS - 1, 1).map(slot =>
      drawnAt(slot * 3, glided[from + slot * 3 + 2]! * WIDGETS.palette.curve.point))
  }
}

/**
 * Where a place across and up the plot, each from 0 to 1, stands in its
 * pixels, whole ones, so every point and every line of the frame sits on the
 * pixel grid.
 */
function pixel(across: number, up: number, width: number): { x: number, y: number } {
  const { height, inset } = WIDGETS.palette.curve
  return {
    x : Math.round(inset.left + across * (width - inset.left - inset.right)),
    y : Math.round(inset.top + (1 - up) * (height - inset.top - inset.bottom))
  }
}

/**
 * Where a ramp step stands before the plot's size is known, as its lightness
 * across and its contrast against the page up, each from 0 to 1.
 */
function placed(scheme: palette.Scheme, token: palette.PaletteName): number[] {
  const color = palette.PALETTE[token]
  return [lightness(color), rise(contrast(color, palette.shadeOf('page', scheme)).ratio)]
}

/**
 * The points one scheme draws, each filled in its ramp step's color and ringed
 * in the scheme's own page, which a reader points at to light and picks.
 */
function points(line: Line, painted: Painted, scheme: palette.Scheme): VNode[] {
  const ladder = palette.LADDERS[painted.color]
  return line.points.map((point, slot) => {
    const token = rampStepOf(ladder, slot)
    return h('circle', {
      class          : ['tm-curve-point', { 'tm-curve-hot': token === painted.hot.value }],
      cx             : point.x,
      cy             : point.y,
      key            : `${scheme}-${slot}`,
      onClick        : () => { painted.pick(token) },
      onPointerenter : () => { painted.hot.value = token },
      onPointerleave : () => { painted.hot.value = undefined },
      r              : point.r,
      style          : {
        fill          : palette.swatch(token),
        pointerEvents : slot < ladder.length ? 'auto' : 'none',
        stroke        : palette.swatch(palette.ROLES.page[scheme])
      }
    }, [h('title', {}, said(scheme, token))])
  })
}

/**
 * The ramp step a slot draws, the last one on the ladder for every slot past
 * its end.
 */
const rampStepOf = (ladder: readonly palette.PaletteName[], slot: number): palette.PaletteName =>
  ladder[Math.min(slot, ladder.length - 1)]!

/**
 * How far up the plot a contrast stands, from 0 at 1:1 to 1 at 21:1 on a
 * logarithmic scale, which is how far apart the thresholds read to the eye.
 */
const rise = (ratio: number): number => Math.log(ratio) / Math.log(WIDEST)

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
    const motion    = usePreferredReducedMotion()
    const { width } = useElementSize(plate, { height: 0, width: 0 }, { box: 'border-box' })
    const color     = computed(() => props.color as palette.DeclaredName)
    const glided    = useTransition(
      () => aimed(color.value, props.step as palette.PaletteName),
      { disabled: computed(() => motion.value === 'reduce'), duration: DURATIONS.settle, easing: CURVE }
    )
    const pick = (token: palette.PaletteName): void => { emit('update:step', token) }

    return () => {
      const wide = Math.round(width.value)
      return h('div', { class: 'tm-curve', ref: plate }, [h('svg', {
        'aria-label' : `The contrast each ramp step of ${palette.NAMES[color.value]} keeps on the light page `
                     + 'and on the dark one',
        class        : 'tm-curve-drawing',
        height       : WIDGETS.palette.curve.height,
        role         : 'img',
        viewBox      : `0 0 ${wide} ${WIDGETS.palette.curve.height}`
      }, wide > 0 ? drawing(glided.value, { color: color.value, hot: hot, pick: pick }, wide) : [])])
    }
  }
})
