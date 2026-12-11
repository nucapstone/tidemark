import * as svg from '@tidemark/kit/drawing'

import shipped from '../../rendered/residuals.json' with { type: 'json' }

/**
 * The reach a reader picks for the residual axis, in centimeters either side
 * of zero, or `all` to reach the end of a median's spread farthest from
 * zero.
 */
export type Axis = (typeof AXES)[number]

/**
 * One gauge's summary of its residuals as `tidemark compare` ships it, the
 * bias, standard deviation, RMSD, mean absolute residual, median, and median
 * absolute deviation in centimeters and the correlation, each empty where it
 * is undefined at the gauge, the passes kept and the passes screened out, the
 * label the site names it by, and the uncertainty of its NAVD 88 offset in
 * centimeters, empty where the catalog measures no offset for the gauge.
 */
export interface Gauge {
  readonly anchor        : boolean
  readonly bias          : number | null
  readonly correlation   : number | null
  readonly deviation     : number | null
  readonly label         : string
  readonly mad           : number
  readonly mean_absolute : number | null
  readonly median        : number
  readonly offset        : number | null
  readonly passes        : number
  readonly rmsd          : number | null
  readonly screened      : number
  readonly station       : string
  readonly tier          : string
  readonly uncertain     : boolean
}

/**
 * One gauge's median residual for one product and stream, in centimeters, and
 * whether the gauge is an anchor whose NAVD 88 offset the comparison trusts.
 */
export interface Pair {
  readonly anchor    : boolean
  readonly median    : number
  readonly product   : string
  readonly station   : string
  readonly stream    : string
  readonly uncertain : boolean
}

/**
 * The gauges of one section of the figure under the heading it carries.
 */
export interface Section {
  readonly gauges : readonly Gauge[]
  readonly label  : string
}

/**
 * Where a residual stands across the plate, `x` placing a value in
 * centimeters and `past` naming the side of the axis a value falls beyond, or
 * zero where it falls inside it, on an axis reaching `reach` either side.
 */
export interface Scale {
  readonly past  : (centimeters: number) => -1 | 0 | 1
  readonly reach : number
  readonly x     : (centimeters: number) => number
}

/**
 * The numbers that lay the figure out at one of its layouts, a plate `width`
 * pixels wide, the column's own width, with the gauge names `inset` pixels in
 * from its left edge and the pass counts ending as far in from its right, the
 * plot between the `left` pixels and the `right`, and the words beside a name
 * `gap` pixels off the plot where the name sits beside it, each section's
 * heading `heading` pixels tall with its label above a hairline, a section
 * past the first set `parted` pixels below the one above it, and each row `row` pixels tall beneath the
 * `top` pixels the goal's label takes, its name's baseline `named` pixels
 * down it and its plot `middle` pixels down it. Where `stacked` is true, each
 * name sits on a line of its own above its plot, with the words beside it on
 * a line `worded` pixels lower that adds as much to the row, and otherwise
 * beside its plot on the lines `linesOf` wraps it into, each `lined` pixels
 * below the one above it, with the words beside it on a line of their own
 * beneath them, the plot set midway down the row. A median is a point of radius `point`, an uncertain
 * anchor's offset a bracket `bracket` pixels tall, and a median or an offset's
 * end past the axis an arrow `arrow.long` pixels long reaching `arrow.half`
 * either side of its row's middle.
 */
export interface Tuning {
  readonly arrow   : { half: number, long: number }
  readonly bracket : number
  readonly gap     : number
  readonly heading : number
  readonly inset   : number
  readonly left    : number
  readonly lined   : number
  readonly middle  : number
  readonly named   : number
  readonly parted  : number
  readonly point   : number
  readonly right   : number
  readonly row     : number
  readonly stacked : boolean
  readonly top     : number
  readonly width   : number
  readonly worded  : number
}

/**
 * The layouts the figure is drawn at, `wide` with each name wrapped beside
 * its plot and `narrow`, for a column too narrow to read the names
 * beside the plot, with each name above it.
 */
export type Layout = 'narrow' | 'wide'

/**
 * The words the figure sets beside a gauge for each tier the lab rates it in
 * other than high, as `Tier` in `tidemark.sources.gauges.ratings` names each.
 */
const BESIDE: Readonly<Record<string, string>> = { lower: 'lower quality', pending: 'pending' }
/**
 * The steps a tick on the residual axis may fall on, in centimeters.
 */
const STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000]
/**
 * The most characters one line of a gauge's name takes in the wide layout
 * before `linesOf` wraps the next word onto a line of its own.
 */
const LINE = 20
/**
 * The most ticks the residual axis sets either side of zero.
 */
const TICKS = 2

export const AXES = ['25', '100', '300', 'all'] as const
/**
 * The reach the figure opens on, ±100 cm.
 */
export const OPENS: Axis = '100'
/**
 * The five centimeters a field survey's protocol is designed to hold the total
 * vertical uncertainty under, drawn either side of zero as the goal each
 * gauge's median residual is drawn against.
 */
export const GOAL = 5
/**
 * Each gauge `tidemark compare` summarized.
 */
export const GAUGES = shipped.gauges as readonly Gauge[]
/**
 * Each gauge's median residual for each product and stream it holds.
 */
export const PAIRS = shipped.pairs as readonly Pair[]
/**
 * The numbers both layouts share.
 */
const SHARED = {
  arrow   : { half: 5, long: 8 },
  heading : 30,
  inset   : 8,
  named   : 15,
  parted  : 18,
  point   : 5,
  top     : 50
}
/**
 * The numbers each layout sets, every one of `Tuning` but the width, which
 * the column the figure stands in sets.
 */
export const TUNINGS: Readonly<Record<Layout, Omit<Tuning, 'width'>>> = {
  narrow : { ...SHARED, bracket: 12, gap: 8, left: 24, lined: 0, middle: 30, right: 50, row: 42, stacked: true, worded: 15 },
  wide   : { ...SHARED, bracket: 14, gap: 10, left: 170, lined: 15, middle: 11, right: 56, row: 22, stacked: false, worded: 0 }
}
/**
 * The narrowest plate the figure sets out at its wide layout, in pixels, where
 * the plot between the names and the pass counts runs at least as wide as the
 * names beside it take, and any narrower plate sets each name above its plot.
 */
export const WIDE_FROM = 2 * TUNINGS.wide.left + TUNINGS.wide.right

/**
 * The words the figure sets beside a gauge, the tier the lab rates it in where
 * that tier is other than high, and `uncertain` on an uncertain anchor.
 */
export const besideOf = (gauge: Gauge): string =>
  [BESIDE[gauge.tier], gauge.uncertain ? 'uncertain' : '']
    .filter(Boolean).join(', ')

/**
 * What kind of gauge the figure names, an anchor or a target, beside the
 * words it sets next to the gauge.
 */
export const kindOf = (gauge: Gauge): string =>
  [gauge.anchor ? 'Anchor' : 'Target', besideOf(gauge)].filter(Boolean).join(', ')

/**
 * The pixels a gauge's row takes at the layout `tuning` sets out, taller by
 * `worded` where the layout stacks the words beside the gauge under its name,
 * and otherwise by `lined` for each line past the first that its wrapped name
 * and the words beside it take.
 */
export const tallOf = (gauge: Gauge, tuning: Pick<Tuning, 'lined' | 'row' | 'stacked' | 'worded'>): number =>
  tuning.stacked
    ? tuning.row + (besideOf(gauge) ? tuning.worded : 0)
    : tuning.row + tuning.lined * (linesOf(gauge).length + (besideOf(gauge) ? 1 : 0) - 1)

/**
 * The lines the wide layout sets a gauge's label on, each word joining the
 * line before it while that line stays within `LINE` characters, and a comma
 * closing a line left off its end.
 */
export function linesOf(gauge: Pick<Gauge, 'label'>): string[] {
  const lines: string[] = []
  for (const word of gauge.label.split(' ')) {
    const last = lines.length - 1
    if (last >= 0 && lines[last]!.length + 1 + word.length <= LINE) lines[last] = `${lines[last]} ${word}`
    else lines.push(word)
  }
  return lines.map(line => line.replace(/,$/u, ''))
}

/**
 * The sides of the axis an uncertain anchor's offset reaches past, beyond the
 * side its median already falls past, empty for any other gauge.
 */
export function cutsOf(gauge: Gauge, scale: Scale): (-1 | 1)[] {
  if (!gauge.uncertain || gauge.offset === null) return []
  const ends = [scale.past(gauge.median - gauge.offset), scale.past(gauge.median + gauge.offset)]
  return [...new Set(ends)].filter((side): side is -1 | 1 => side !== 0 && side !== scale.past(gauge.median))
}

/**
 * The anchors apart from the targets, each section ordered by its median.
 */
export const sectionsOf = (gauges: readonly Gauge[] = GAUGES): Section[] =>
  ([['Anchors', true], ['Targets', false]] as const).map(([label, anchor]) => ({
    gauges : gauges.filter(gauge => gauge.anchor === anchor).toSorted((a, b) => a.median - b.median),
    label
  }))

/**
 * The scale the residual axis takes at `axis`, reaching at `all` the end of
 * the median absolute deviation farthest from zero.
 */
export function scaleOf(axis: Axis, tuning: Tuning, gauges: readonly Gauge[] = GAUGES): Scale {
  const reach = axis === 'all' ? Math.max(...gauges.map(gauge => Math.abs(gauge.median) + gauge.mad)) : Number(axis)
  return {
    past  : centimeters => Math.abs(centimeters) > reach ? (Math.sign(centimeters) as -1 | 1) : 0,
    reach,
    x     : centimeters =>
      svg.lerp(tuning.left, tuning.width - tuning.right, (svg.clamp(centimeters, -reach, reach) + reach) / (2 * reach))
  }
}

/**
 * The ticks on an axis reaching `reach` centimeters either side of zero, on the
 * smallest step that sets at most `TICKS` either side.
 */
export function ticksOf(reach: number): number[] {
  const step = STEPS.find(each => reach / each <= TICKS) ?? STEPS.at(-1)!
  const most = Math.floor(reach / step) * step
  return svg.range(-most, most, step)
}
