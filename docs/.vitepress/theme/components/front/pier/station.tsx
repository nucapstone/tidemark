import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { type Layout, type Tier, by } from '../../../../lib/shared/front/pier/layout.ts'
import { radarOf, seabedOf }          from './instruments.tsx'

/**
 * Where the station's parts stand across the drawing and down it, in its
 * own pixels: the pier's edges, its deck, its piles and their width, the
 * stilling well's edges and middle, the radar's mouth and the davit holding
 * it, and the walers, which the well's collars and the steel brackets share.
 */
interface Frame {
  readonly davit     : number
  readonly deck      : number
  readonly foot      : number
  readonly pierLeft  : number
  readonly pierRight : number
  readonly pileW     : number
  readonly piles     : readonly number[]
  readonly tier      : Tier
  readonly top       : number
  readonly walers    : readonly [high: number, middle: number, low: number]
  readonly wellLeft  : number
  readonly wellMid   : number
  readonly wellRight : number
  readonly y         : (cm: number) => number
}

/**
 * The station drawn beside the plot, where its well and its radar stand,
 * and the drawing of it around the water and the echo the caller sets inside
 * the well.
 */
export interface Station {
  readonly mouth     : number
  readonly wellLeft  : number
  readonly wellMid   : number
  readonly wellRight : number
  readonly draw      : (water: VNode) => VNode
}

/**
 * The levels in centimeters on NAVD 88 the three walers stand at, above mean
 * higher high water, near the middle of the tide, and above mean lower low
 * water.
 */
const WALERS = [158, 10, -144] as const
/**
 * Mean higher high and mean lower low water in centimeters on NAVD 88,
 * from NOAA's 1983–2001 tidal datums, relative to MLLW.
 * https://tidesandcurrents.noaa.gov/benchmarks/8418150.html
 */
const HIGH = 301.9 - 160.1
const LOW  = -160.1

/** A timber brace of uniform thickness between two bolts. */
function braceOf(from: svg.Point, to: svg.Point, thickness: number): string {
  const length   = svg.distance(from, to)
  const [nx, ny] = [(from[1] - to[1]) / length * thickness / 2, (to[0] - from[0]) / length * thickness / 2]
  return svg.polygon([[from[0] + nx, from[1] + ny], [to[0] + nx, to[1] + ny], [to[0] - nx, to[1] - ny], [from[0] - nx, from[1] - ny]])
}

/**
 * The diagonal sway braces across each bay between two piles, crossing from
 * the upper waler to the middle one, and on a wider layout from the middle
 * one to the lower, each crossing bolted where its two braces meet.
 */
function bracesOf({ pileW, piles, tier, walers: [high, middle, low] }: Frame): VNode[] {
  const thick = by(tier, 2.2, 2.5, 2.8)
  return piles.slice(1).flatMap((pile, at) => {
    const [a, b] = [piles[at]! + pileW / 2, pile + pileW / 2]
    const bays   = tier === 'narrow' ? [[high, middle, thick]] as const : [[high, middle, thick], [middle, low, thick * 0.92]] as const
    return bays.flatMap(([upper, lower, width]) => [
      <path class='fill-pier-brace stroke-pier-grain stroke-0.9 opacity-90' d={braceOf([a, upper], [b, lower], width)} stroke-linejoin='round' />,
      <path class='fill-pier-brace stroke-pier-grain stroke-0.9 opacity-90' d={braceOf([b, upper], [a, lower], width)} stroke-linejoin='round' />,
      <circle class='fill-deep opacity-85' cx={svg.fmt((a + b) / 2)} cy={svg.fmt((upper + lower) / 2)} r={0.85} />
    ])
  })
}

/**
 * The deck, its pile cap, its curb, and on a wider layout a mooring bollard
 * at its seaward end.
 */
function deckOf({ deck, pierLeft, pierRight, pileW, piles, tier }: Frame): (VNode | null)[] {
  const [deckH, capH] = [5, 5.5]
  const across        = pierRight - pierLeft
  const joints        = svg.range(pierLeft + by(tier, 6, 7, 8), pierRight - 2, by(tier, 6, 7, 8))
    .map(x => svg.plumb(x, deck + 0.6, deck + deckH - 0.6))
    .join(' ')
  const r             = pierRight
  return [
    <rect class='fill-pier-cap stroke-pier-grain stroke-1.15' height={capH} rx={0.7} width={svg.fmt(across + 1)}
      x={svg.fmt(pierLeft - 0.5)} y={svg.fmt(deck + deckH)} />,
    ...piles.map(x => <circle class='fill-deep opacity-85' cx={svg.fmt(x + pileW / 2)} cy={svg.fmt(deck + deckH + capH / 2)} r={1} />),
    <rect class='fill-pier-deck stroke-pier-grain stroke-1.2' height={deckH} rx={0.8} width={svg.fmt(across + 3.5)}
      x={svg.fmt(pierLeft - 1.5)} y={svg.fmt(deck)} />,
    <path class='fill-none stroke-pier-grain/50 stroke-0.75' d={joints} />,
    <rect class='fill-pier-curb stroke-pier-grain stroke-0.9' height={2.2} rx={0.5} width={svg.fmt(across + 2)}
      x={svg.fmt(pierLeft - 1)} y={svg.fmt(deck - 2.2)} />,
    tier === 'narrow' ? null : (
      <path class='fill-deep stroke-page stroke-0.75' stroke-linejoin='round' d={svg.polygon([
        [r - 6.8, deck - 2.2], [r - 2.6, deck - 2.2], [r - 3.3, deck - 5.4], [r - 2.2, deck - 5.4],
        [r - 2.2, deck - 6.7], [r - 7.2, deck - 6.7], [r - 7.2, deck - 5.4], [r - 6.1, deck - 5.4]
      ])} />
    )
  ]
}

/**
 * The tide-gauge shelter on the deck, its clapboard walls under a gable
 * roof, its door and instrument window, or on a phone its window alone, and
 * the telemetry mast on its roof with its blinking light.
 */
function shelterOf({ deck, pierLeft, tier }: Frame, still: boolean): VNode {
  const [w, h]  = [by(tier, 21, 30, 36), by(tier, 16, 19, 20)]
  const middle  = pierLeft + by(tier, 13.5, 20.5, 25)
  const [l, r]  = [middle - w / 2, middle + w / 2]
  const wall    = deck - (h - Math.round(h * 0.38))
  const peak    = deck - h
  const mast    = middle - w * 0.28
  const tip     = peak - by(tier, 4.5, 5, 5.5)
  const courses = [3, 6, 9].map(step => wall + step).filter(at => at < deck - 1.5)
  return (
    <g>
      <path class='fill-none stroke-deep stroke-1.15' stroke-linecap='round'
        d={`${svg.plumb(mast, wall, tip)} ${svg.level(tip + 2.2, mast - 3.2, mast + 3.2)} ${svg.level(tip + 4.8, mast - 2.2, mast + 2.2)}`} />
      <circle class={['fill-celadon stroke-page stroke-0.9', still ? '' : 'motion-safe:animate-pier-blink']} cx={svg.fmt(mast)} cy={svg.fmt(tip - 0.6)} r={1.45} />
      <path class='fill-pier-shelter stroke-deep stroke-1.2' d={svg.polygon([[l, deck], [l, wall], [middle, peak], [r, wall], [r, deck]])}
        stroke-linejoin='round' />
      {courses.map(at => <path class='fill-none stroke-deep/30 stroke-0.75' d={svg.level(at, l + 1, r - 1)} />)}
      <path class='fill-pier-roof stroke-deep stroke-0.9' stroke-linejoin='round' d={svg.polygon([
        [l - 2.2, wall + 1], [middle, peak - 1.6], [r + 2.2, wall + 1], [r + 0.6, wall + 1.8], [middle, peak + 0.8], [l - 0.6, wall + 1.8]
      ])} />
      {tier === 'narrow'
        ? <rect class='fill-pier-window stroke-deep stroke-0.9' height={5} rx={0.7} width={6} x={svg.fmt(middle - 3)} y={svg.fmt(wall + 2.5)} />
        : [
          <rect class='fill-pier-door stroke-deep stroke-0.75' height={svg.fmt(Math.max(6, deck - wall - 2))} rx={0.5} width={6.5}
            x={svg.fmt(l + 3.5)} y={svg.fmt(wall + 2)} />,
          <rect class='fill-pier-window stroke-deep stroke-0.9' height={5.5} rx={0.7} width={7.5} x={svg.fmt(r - 11.5)} y={svg.fmt(wall + 2.5)} />,
          <path class='fill-none stroke-deep/30 stroke-0.75' d={svg.plumb(r - 7.75, wall + 2.5, wall + 8)} />
        ]}
    </g>
  )
}

/**
 * One pile, dry timber above mean higher high water, wet creosote and a belt
 * of barnacles through the tide, and marine growth below mean lower low
 * water, with its edges, a glint down its face, and the wrack line at high
 * water.
 */
function pileOf({ deck, foot, pileW, y }: Frame, x: number): VNode {
  const top  = deck + 10.5
  const base = foot + 3.5
  const dry  = y(HIGH)
  const wet  = y(LOW)
  const band = (from: number, to: number, fill: string): VNode =>
    <rect class={fill} height={svg.fmt(to - from)} width={pileW} x={svg.fmt(x)} y={svg.fmt(from)} />
  return (
    <g>
      {band(top, dry, 'fill-pier-dry')}
      {band(dry, wet, 'fill-pier-wet')}
      {band(dry + 2, dry + 2 + Math.min(26, Math.max(10, (wet - dry) * 0.16)), 'fill-pier-barnacle')}
      {band(wet, base, 'fill-pier-growth')}
      <path class='fill-none stroke-pier-glint stroke-1' d={svg.plumb(x + 1.35, top + 1, foot - 1)} />
      <path class='fill-none stroke-pier-wrack stroke-1.1' d={svg.level(y(HIGH), x, x + pileW)} />
      <path class='fill-none stroke-pier-grain stroke-1.15' d={`${svg.plumb(x, top, base)} ${svg.plumb(x + pileW, top, base)}`} />
    </g>
  )
}

/**
 * The wharf in cross section: its braces behind its piles, the walers bolted
 * across them, the steel brackets clamping the well to the outer pile, the
 * deck, the davit carrying the radar out over the well on its knee brace,
 * the shelter, and ticks on the outer pile at mean higher high water and
 * mean lower low water.
 */
function pierOf(frame: Frame, still: boolean): VNode {
  const { davit, deck, pileW, piles, walers, wellLeft, wellMid, y } = frame
  const outer   = piles.at(-1)! + pileW
  const [l, w]  = [piles[0]! - 1.5, outer - piles[0]! + 3]
  const knee    = Math.min(walers[0] - 6, deck + 24.5)
  const shelter = frame.pierLeft + by(frame.tier, 13.5, 20.5, 25) + by(frame.tier, 21, 30, 36) / 2
  return (
    <g aria-hidden='true' pointer-events='none'>
      {bracesOf(frame)}
      {piles.map(x => pileOf(frame, x))}
      {walers.map(at => (
        <g>
          <rect class='fill-pier-waler stroke-pier-grain stroke-1.1' height={3.2} rx={0.6} stroke-linejoin='round'
            width={svg.fmt(w)} x={svg.fmt(l)} y={svg.fmt(at - 1.6)} />
          {piles.map(x => <circle class='fill-deep opacity-85' cx={svg.fmt(x + pileW / 2)} cy={svg.fmt(at)} r={0.95} />)}
          <rect class='fill-pier-bracket stroke-deep stroke-0.9' height={2.6} width={svg.fmt(Math.max(2, wellLeft - outer + 1))}
            x={svg.fmt(outer - 0.5)} y={svg.fmt(at - 1.3)} />
          <path class='fill-none stroke-deep stroke-1.4' d={svg.plumb(outer, at - 2.6, at + 2.6)} stroke-linecap='round' />
        </g>
      ))}
      {deckOf(frame)}
      <path class='fill-none stroke-deep stroke-1.4 opacity-80' d={`M${svg.xy([outer, knee])} L${svg.xy([wellLeft + 1, davit + 0.5])}`}
        stroke-linecap='round' />
      <path class='fill-none stroke-deep stroke-1.75' stroke-linecap='round' stroke-linejoin='round'
        d={`M${svg.xy([shelter - 0.5, deck - 2.6])} H${svg.fmt(shelter + 1.5)} V${svg.fmt(davit)} H${svg.fmt(wellMid)}`} />
      {shelterOf(frame, still)}
      <path class='fill-none stroke-celadon-shown stroke-1.25 opacity-80' stroke-linecap='round'
        d={`${svg.level(y(HIGH), outer + 0.5, outer + 3.8)} ${svg.level(y(LOW), outer + 0.5, outer + 3.8)}`} />
    </g>
  )
}

/**
 * The well's casing over its water: the walls of the cutaway, a weather rim
 * at its mouth, a glint down its inside, a tick at every half meter, the
 * collars at the walers, and the intake at its foot, where the harbor comes
 * in through ports either side.
 */
function casingOf({ foot, top, walers, wellLeft, wellMid, wellRight, y }: Frame): VNode {
  const across = wellRight - wellLeft
  const ticks  = svg.range(-200, 250, 50)
    .filter(cm => y(cm) >= top + 10 && y(cm) <= foot - 8)
    .map(cm => svg.level(y(cm), wellRight - 1 - (cm % 100 === 0 ? 4.5 : 2.5), wellRight - 1))
    .join(' ')
  const collar = (at: number, tall: number): VNode =>
    <rect class='fill-deep opacity-80' height={tall} rx={1} width={svg.fmt(across + 6)} x={svg.fmt(wellLeft - 3)} y={svg.fmt(at - tall / 2)} />
  return (
    <g aria-hidden='true' pointer-events='none'>
      <path class='fill-none stroke-deep stroke-2' d={`${svg.plumb(wellLeft, top, foot)} ${svg.plumb(wellRight, top, foot)}`} stroke-linecap='round' />
      {collar(top, 2.8)}
      <path class='fill-none stroke-ground-lift/28 stroke-1.25' d={svg.plumb(wellLeft + 2.5, top + 4, foot - 4)} stroke-linecap='round' />
      <path class='fill-none stroke-deep/36 stroke-0.75' d={ticks} stroke-linecap='round' />
      {walers.map(at => collar(at, 3.2))}
      <path class='fill-deep/24 stroke-deep stroke-1.3' stroke-linejoin='round'
        d={`M${svg.xy([wellLeft + 4, foot])} L${svg.xy([wellMid - 5, foot + 6])} H${svg.fmt(wellMid + 5)} L${svg.xy([wellRight - 4, foot])}`} />
      <path class='fill-none stroke-celadon-shown stroke-1.4 dash-gap' stroke-linecap='round'
        d={`${svg.level(foot - 8, wellLeft - 5, wellLeft + 3)} ${svg.level(foot - 8, wellRight - 3, wellRight + 5)}`} />
      {[-3, 0, 3].map(dx => <circle class='fill-celadon-shown' cx={svg.fmt(wellMid + dx)} cy={svg.fmt(foot + 3)} r={1.1} />)}
    </g>
  )
}

/**
 * Portland's station in cross section beside the plot, from `left` across
 * and from `top` to `foot` down, on the NAVD 88 axis `y` draws: the wharf at
 * Maine State Pier on its piles, the stilling well clamped to it, cut away
 * to show the water the caller sets inside, and the radar over it, the
 * radar's light blinking unless `still`.
 */
export function stationOf(layout: Layout, clip: string, still: boolean): Station {
  const { edge: pierRight, end, foot, pier: left, tier, top, well: wellLeft, y } = layout
  const [pierW, wellW]      = [pierRight - left, end - wellLeft]
  const pileW               = by(tier, 6.2, 6.4, 7.2)
  const mouth               = top + 12
  const scale               = by(tier, 0.54, 0.64, 0.7)
  const frame: Frame        = {
    davit     : mouth - 28 * scale,
    deck      : top - 7,
    foot      : foot,
    pierLeft  : left,
    pierRight : pierRight,
    pileW     : pileW,
    piles     : tier === 'narrow' ? [left + 3.5, pierRight - 2.5 - pileW] : [left + 3.5, left + pierW * 0.43, pierRight - 2.5 - pileW],
    tier      : tier,
    top       : top,
    walers    : [y(WALERS[0]), y(WALERS[1]), y(WALERS[2])],
    wellLeft  : wellLeft,
    wellMid   : wellLeft + wellW / 2,
    wellRight : wellLeft + wellW,
    y         : y
  }
  const { wellMid, wellRight } = frame
  return {
    mouth     : mouth,
    wellLeft  : wellLeft,
    wellMid   : wellMid,
    wellRight : wellRight,
    draw: water => (
      <g aria-hidden='true' pointer-events='none'>
        <defs>
          <clipPath id={clip}><rect height={foot - top} rx={2} width={wellW} x={wellLeft} y={top} /></clipPath>
        </defs>
        {pierOf(frame, still)}
        {seabedOf(left - 5, wellRight + 8, foot)}
        <rect class='fill-pier-well' height={foot - top} rx={2} width={wellW} x={wellLeft} y={top} />
        <g clip-path={`url(#${clip})`}>
          <path class='fill-none stroke-celadon-shown/55 stroke-1.1 dash-branch' d={
            `M${svg.xy([wellMid - 3.5, mouth + 2])} L${svg.xy([wellLeft + 5, foot - 6])} `
            + `M${svg.xy([wellMid + 3.5, mouth + 2])} L${svg.xy([wellRight - 5, foot - 6])}`
          } />
          {water}
        </g>
        {casingOf(frame)}
        {radarOf(wellMid, mouth, frame.davit, scale, still)}
      </g>
    )
  }
}
