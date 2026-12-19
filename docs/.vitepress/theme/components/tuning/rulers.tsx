import * as svg              from '@tidemark/kit/drawing'
import { tv }                from 'tailwind-variants/lite'
import type { Ref, VNode }   from 'vue'

import * as tuning   from '../../../lib/shared/tuning/transfers.ts'
import { inDrawing } from '../../shared/drawn.tsx'

/**
 * The classes each part of the two-ruler tuning figure takes, matching the
 * site's raised plate, serif headline, three-ink strands, and Cashmere margin
 * band across both color schemes.
 */
export const PARTS = tv({
  slots: {
    band      : 'veil-cashmere-shown/30',
    bestRing  : 'pen-ink stroke-2',
    body      : 'grid gap-10 px-10 pt-12 pb-10 @min-600:p-14 @min-1000:gap-14 @min-1000:px-18 @min-1000:pt-18 @min-1000:pb-14',
    bracket   : 'pen-cashmere-shown stroke-1.2',
    breakMark : 'pen-quiet stroke-1.2',
    cell      : 'veil-cashmere-shown/60',
    fade      : 'motion-safe:animate-rises',
    fifth     : 'fill-toronto-shown',
    head      : 'grid max-w-688',
    keptDot   : 'fill-toronto-shown stroke-raised stroke-1.5',
    keptRing  : 'fill-raised stroke-toronto-shown stroke-2',
    label     : 'edged font-numerals text-11 tracking-0.1 uppercase',
    leader    : 'pen-quiet stroke-1 opacity-60',
    margin    : 'pen-cashmere-shown stroke-1.5 dash-guide',
    plate     : '@container rounded-8 border border-rule bg-raised',
    pop       : 'origin-center transform-fill motion-safe:animate-ring-pops',
    root      : 'fill-ink',
    rootHalo  : 'fill-none stroked-ink/24 stroke-5.5',
    rootKept  : 'fill-toronto-shown',
    rule      : 'pen-rule stroke-1',
    stage     : 'relative min-w-0',
    strand    : 'fill-none dash-whole motion-safe:animate-ring-draws motion-safe:transition-opacity motion-safe:duration-hover',
    svg       : 'block h-auto w-full cursor-crosshair touch-pan-y',
    title     : 'm-0 border-b border-rule pb-4 font-title text-20/1.3 tracking-0.01 text-ink tabular-nums'
  }
})()

/**
 * Centimeters to two places.
 */
export const cm = (value: number): string => value.toFixed(2)

/**
 * Approximate width in pixels of a label run set in tracked mono capitals.
 */
const across = (text: string): number => text.length * 7.7

/**
 * A horizontal run of text from its left edge to its right edge.
 */
type Span = readonly [number, number]

/**
 * Horizontal span of `text` placed at `x` under `anchor`.
 */
function spanOf(x: number, text: string, anchor: 'end' | 'middle' | 'start'): Span {
  const width = across(text)
  const left  = anchor === 'start' ? x : anchor === 'middle' ? x - width / 2 : x - width
  return [left, left + width]
}

/**
 * Whether two horizontal runs stand at least `gap` pixels apart.
 */
const clear = (one: Span, two: Span, gap = 10): boolean => one[1] + gap <= two[0] || two[1] + gap <= one[0]

/**
 * The drawing's frame at a column `w` pixels across, scaling the lower ruler
 * linearly from zero to the plain-reduction limit (`20 km`) across most of
 * the width, followed by a break and the transfer-only radii folded evenly.
 */
export function frameOf(w: number) {
  const wide      = w >= 520
  const full      = w >= 1000
  const l         = wide ? 16 : 8
  const r         = w - l
  const top       = wide ? 104 : 114
  const bot       = top + (full ? 300 : wide ? 260 : 210)
  const h         = bot + 74
  const span      = r - l
  const x0        = l + 4
  const x1        = l + span * (wide ? 0.7 : 0.72)
  const lin       = (km: number): number => x0 + km / tuning.PLAIN_LIMIT_KM * (x1 - x0)
  const fold      = l + span * (wide ? 0.75 : 0.79)
  const tailStart = fold + span * 0.04
  const step      = tuning.TAIL_KM.length > 1 ? (r - tailStart) / (tuning.TAIL_KM.length - 1) : 0
  const tail      = new Map(tuning.TAIL_KM.map((km, index) => [km, tailStart + index * step]))
  const kmX       = (km: number): number => tail.get(km) ?? lin(km)
  const sx        = (score: number): number =>
    l + (Math.min(score, tuning.RULER.ceiling) - tuning.RULER.low) / (tuning.RULER.ceiling - tuning.RULER.low) * span
  return { bot, fold, h, kmX, l, lin, r, sx, top, w, wide }
}

export type Frame = ReturnType<typeof frameOf>

/**
 * Clamps a centered label's anchor inside the drawing's two ends.
 */
const inside = (f: Frame, x: number, text: string): number =>
  Math.min(Math.max(x, f.l + across(text) / 2), f.r - across(text) / 2)

/**
 * A run of tracked small capitals on the drawing, edged in the ground so it
 * stays legible over strands.
 */
export function words(
  x      : number,
  y      : number,
  text   : string,
  anchor : 'end' | 'middle' | 'start' = 'start',
  tone   = 'fill-quiet'
): VNode {
  return (
    <text class={[PARTS.label(), tone]} text-anchor={anchor} x={svg.fmt(x)} y={svg.fmt(y)}>{text}</text>
  )
}

/**
 * The radius root nearest horizontal position `x` on the lower ruler.
 */
const nearestRadius = (f: Frame, x: number): number =>
  tuning.RADII_KM.reduce((near, km) => (Math.abs(f.kmX(km) - x) < Math.abs(f.kmX(near) - x) ? km : near), tuning.RADII_KM[0]!)

/**
 * Pointer handler highlighting every strand leaving the nearest radius root
 * while the pointer moves across the plot.
 */
export const holding = (f: Frame, drawn: Ref<SVGSVGElement | undefined>, held: Ref<number | null>) => (event: PointerEvent): void => {
  const [x, y] = inDrawing(drawn.value, event)
  held.value   = y < f.top + 6 || y > f.bot + 14 ? null : nearestRadius(f, x)
}

/**
 * The score ticks on row `y`, omitting any tick that crowds the band or the
 * past-ceiling label, and carrying the unit on the last tick.
 */
export function scoreTicks(f: Frame): VNode[] {
  const ticks     = svg.range(tuning.RULER.low, tuning.RULER.ceiling - 0.1, 0.2)
  const lastTick  = ticks.at(-1)!
  const bandSpan  = [f.sx(tuning.PICK.best) - 6, f.sx(tuning.PICK.margin) + 6] as Span
  const y         = f.top - 8
  const pastWide  = `${tuning.PAST} past ${tuning.RULER.ceiling.toFixed(1)}`
  const pastUpper = `${tuning.PAST} past`
  const pastLower = tuning.RULER.ceiling.toFixed(1)
  const taken     = [bandSpan, spanOf(f.r, f.wide ? pastWide : pastUpper, 'end')]
  let lowDrawn    = false
  const drawn     = ticks.flatMap(value => {
    const rounded = Number(value.toFixed(1))
    const text    = f.wide && Math.abs(rounded - lastTick) < 0.05 ? `${rounded.toFixed(1)} cm` : rounded.toFixed(1)
    const anchor  = rounded === tuning.RULER.low ? 'start' : 'middle'
    const span    = spanOf(f.sx(rounded), text, anchor)
    if (!taken.every(each => clear(span, each, 12))) return []
    if (rounded === tuning.RULER.low) lowDrawn = true
    return [words(f.sx(rounded), y, text, anchor)]
  })
  if (f.wide) {
    return [...drawn, ...(tuning.PAST > 0 ? [words(f.r, y, pastWide, 'end')] : [])]
  }
  return [
    ...drawn,
    ...(lowDrawn ? [] : [words(f.l, f.top + 20, tuning.RULER.low.toFixed(1), 'start')]),
    ...(tuning.PAST > 0
      ? [words(f.r, y - 15, pastUpper, 'end'), words(f.r, y, pastLower, 'end')]
      : [])
  ]
}

/**
 * The band bracket and Best/Kept callouts above the upper score ruler,
 * stepping down to shorter labels when the column is narrow and stacking onto
 * two rows on a phone so leaders and words never collide.
 */
export function callouts(f: Frame): VNode {
  const bx         = f.sx(tuning.PICK.best)
  const kx         = f.sx(tuning.PICK.rms)
  const mx         = f.sx(tuning.PICK.margin)
  const bandText   = (f.wide ? ['Within 1 SE of best', 'Within 1 SE'] : ['Within 1 SE of best'])
    .find(each => across(each) <= mx - bx + 24) ?? 'Within 1 SE'
  const bestOffers = [`Best · ${tuning.NAMES[tuning.BEST_ROW.transfer]} ${cm(tuning.PICK.best)}`, `Best · ${cm(tuning.PICK.best)}`]
  const keptOffers = [`Kept · ${tuning.PICK_KM} km pick ${cm(tuning.PICK.rms)}`, `Kept · ${cm(tuning.PICK.rms)}`]
  if (!f.wide) {
    return (
      <g class={PARTS.fade()} style={{ animationDelay: 'var(--tm-time-fill)' }}>
        <path class={PARTS.bracket()} d={`M${svg.fmt(bx)} 45 V40 H${svg.fmt(mx)} V45`} />
        {words(inside(f, (bx + mx) / 2, bandText), 34, bandText, 'middle', 'fill-cashmere-text')}
        <path class={PARTS.leader()} d={`M${svg.fmt(bx)} 63 V${svg.fmt(f.top - 8)}`} />
        <path class={PARTS.leader()} d={`M${svg.fmt(kx)} 79 V${svg.fmt(f.top - 8)}`} />
        {words(inside(f, bx, `Best ${cm(tuning.PICK.best)}`), 58, `Best ${cm(tuning.PICK.best)}`, 'middle', 'fill-celadon-text')}
        {words(inside(f, kx + 18, `Kept ${cm(tuning.PICK.rms)}`), 74, `Kept ${cm(tuning.PICK.rms)}`, 'middle', 'fill-toronto-shown')}
      </g>
    )
  }
  const chosen = bestOffers.map((bestText, index) => {
    const keptText = keptOffers[Math.min(index, keptOffers.length - 1)]!
    const bestAt   = inside(f, bx, bestText)
    const keptAt   = inside(f, kx, keptText)
    return { bestAt, bestText, clear: clear(spanOf(bestAt, bestText, 'middle'), spanOf(keptAt, keptText, 'middle'), 14), keptAt, keptText }
  }).find(each => each.clear) ?? {
    bestAt   : inside(f, bx, bestOffers.at(-1)!),
    bestText : bestOffers.at(-1)!,
    keptAt   : inside(f, kx, keptOffers.at(-1)!),
    keptText : keptOffers.at(-1)!
  }
  return (
    <g>
      <path class={PARTS.bracket()} d={`M${svg.fmt(bx)} 45 V40 H${svg.fmt(mx)} V45`} />
      {words(inside(f, (bx + mx) / 2, bandText), 34, bandText, 'middle', 'fill-cashmere-text')}
      <g class={PARTS.fade()} style={{ animationDelay: 'var(--tm-time-fill)' }}>
        <path class={PARTS.leader()} d={`M${svg.fmt(bx)} 69 V${svg.fmt(f.top - 8)}`} />
        <path class={PARTS.leader()} d={`M${svg.fmt(kx)} 69 V${svg.fmt(f.top - 8)}`} />
        {words(chosen.bestAt, 64, chosen.bestText, 'middle', 'fill-celadon-text')}
        {words(chosen.keptAt, 64, chosen.keptText, 'middle', 'fill-toronto-shown')}
      </g>
    </g>
  )
}

/**
 * The reach labels on row 1 and ratio cues on row 2 beneath the lower ruler,
 * filtered so adjacent labels stay clear at every column width.
 */
function rulerLabels(f: Frame): VNode[] {
  const { bot, r, wide } = f
  const reaches = tuning.RADII_KM.flatMap(km => {
    const end   = km === tuning.WIDEST
    const kept  = km === tuning.PICK_KM
    const limit = km === tuning.PLAIN_LIMIT_KM
    const shown = wide || kept || limit || end || km === 10
    const text  = kept || limit || end ? `${km} km` : String(km)
    const tone  = kept ? 'fill-toronto-shown' : 'fill-quiet'
    return shown ? [{ anchor: end ? 'end' as const : 'middle' as const, text, tone, x: end ? r : f.kmX(km) }] : []
  })
  const last     = reaches.find(each => each.anchor === 'end')
  const lastSpan = last ? spanOf(last.x, last.text, 'end') : undefined
  const labeled  = reaches.filter(each => each === last || !lastSpan || clear(spanOf(each.x, each.text, each.anchor), lastSpan, 6))
  const cues = [
    { anchor: 'middle' as const, text: wide ? `1/${tuning.CELLS} of ${tuning.PLAIN_LIMIT_KM} km plain limit` : `1/${tuning.CELLS} reach`, tone: 'fill-toronto-shown', x: (f.kmX(tuning.PICK_KM) + f.kmX(tuning.PLAIN_LIMIT_KM)) / 2 },
    ...(wide && tuning.TAIL_KM.length > 0 ? [{ anchor: 'end' as const, text: 'FES transfer', tone: 'fill-quiet', x: r }] : [])
  ]
  const placed: Span[] = []
  const fits = cues.filter(each => {
    const span = spanOf(each.x, each.text, each.anchor)
    if (!placed.every(other => clear(span, other, 10))) return false
    placed.push(span)
    return true
  })
  return [
    ...labeled.map(each => words(each.x, bot + 29, each.text, each.anchor, each.tone)),
    ...fits.map(each => words(each.x, bot + 45, each.text, each.anchor, each.tone))
  ]
}

/**
 * The lower reach ruler: scaled linearly to the plain-reduction limit in even
 * cells with the kept reach filled in Toronto, a break mark, and the folded
 * transfer-only radii past it.
 */
export function scaledRuler(f: Frame, held: number | null): VNode[] {
  const { bot, fold, l, r } = f
  const notches = Array.from({ length: tuning.CELLS }, (_, index) => f.lin((index + 1) / tuning.CELLS * tuning.PLAIN_LIMIT_KM))
  return [
    <path class={PARTS.rule()} d={`M${l} ${bot} H${svg.fmt(fold - 5)}`} />,
    <path class={PARTS.rule()} d={`M${svg.fmt(fold + 5)} ${bot} H${svg.fmt(r)}`} />,
    <path class={PARTS.breakMark()} d={`M${svg.fmt(fold - 8)} ${bot + 5} L${svg.fmt(fold - 2)} ${bot - 5} M${svg.fmt(fold + 2)} ${bot + 5} L${svg.fmt(fold + 8)} ${bot - 5}`} stroke-linecap='round' />,
    <g class={PARTS.fade()} style={{ animationDelay: 'var(--tm-time-fill)' }}>
      {notches.map((x, index) => {
        const from = index === 0 ? f.lin(0) : notches[index - 1]! + 1.5
        return <rect class={index === 0 ? PARTS.fifth() : PARTS.cell()} data-cell={index + 1} height={9} rx={1.5} width={svg.fmt(Math.max(2, x - 1.5 - from))} x={svg.fmt(from)} y={bot + 6} />
      })}
    </g>,
    ...tuning.RADII_KM.flatMap(km => {
      const cx   = svg.fmt(f.kmX(km))
      const kept = km === tuning.PICK_KM
      const rDot = kept ? 4.5 : km === tuning.PLAIN_LIMIT_KM ? 4 : 3.5
      const dot  = <circle class={kept ? PARTS.rootKept() : PARTS.root()} cx={cx} cy={bot} data-root={km} r={rDot} />
      return held === km
        ? [<circle class={PARTS.rootHalo()} cx={cx} cy={bot} r={kept ? 4.5 : 3.5} />, dot]
        : [dot]
    }),
    ...rulerLabels(f)
  ]
}
