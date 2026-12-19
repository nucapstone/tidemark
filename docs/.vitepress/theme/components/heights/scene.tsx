import { Tabs }                                  from '@tidemark/kit/controls'
import * as svg                                  from '@tidemark/kit/drawing'
import { type CSSProperties, type Ref, type VNode, computed } from 'vue'

import * as marks                                                                    from '../../../lib/shared/drawing/marks.ts'
import { tone }                                                                      from '../../../lib/shared/drawing/paint.ts'
import { type Beat, type Column, type Geo, PENS, m, waveAt, zeroAt }                 from '../../../lib/shared/heights/climb.ts'
import { GLIDE }                                                                     from '../../shared/cards.tsx'
import { LOOK, MATH }                                                                from '../../shared/drawn.tsx'

/**
 * The classes of a part that surfaces as the play-through reaches it.
 */
export const SURFACES = 'motion-safe:animate-prose-surfaces'

/**
 * Builds the vertical tablist stepping the climb drawing across its four beats.
 */
export function useClimbTabs(beat: Ref<number>, opened: Ref<boolean>, scene?: string): Tabs {
  return new Tabs(computed({
    get : () => String(beat.value),
    set : value => {
      if (value === null) return
      opened.value = true
      beat.value   = Number(value)
    }
  }), {
    ids         : scene ? { content: () => scene } : undefined,
    label       : 'Steps to NAVD 88',
    orientation : 'vertical',
    panels      : scene !== undefined
  })
}

export type ClimbTabs = Tabs

/**
 * The delay of a part of the play-through, in beats of the declared travel time.
 */
export const at = (beats: number): CSSProperties => ({ animationDelay: `calc(${beats} * var(--tm-time-travel))` })

/**
 * The words of the drawing in the small numerals, set off the plate by a halo
 * `halo` pixels wide.
 */
const label = (x: number, y: number, words: string, anchor: 'end' | 'middle' | 'start' = 'start', halo = 3): VNode => (
  <text class={LOOK.label()} paint-order='stroke' stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width={halo}
    text-anchor={anchor} x={svg.fmt(x)} y={svg.fmt(y)}>{words}</text>
)

/**
 * A length at `x` from `from` to `to`, its heads at both ends, drawn short of
 * the span where the span is too short to hold two heads.
 */
function dim(x: number, from: number, to: number, line: string, head: string): VNode[] {
  const up       = to < from ? 1 : -1
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)]
  if (hi - lo < 20) {
    return [
      <path class={line} d={svg.plumb(x, lo - 16, hi + 16)} />,
      <path class={head} d={marks.arrowhead([x, lo], -1)} />,
      <path class={head} d={marks.arrowhead([x, hi], 1)} />
    ]
  }
  return [
    <path class={line} d={svg.plumb(x, from, to)} />,
    <path class={head} d={marks.arrowhead([x, to], up)} />,
    <path class={head} d={marks.arrowhead([x, from], -up)} />
  ]
}

/**
 * A length in one of the page's hues, its letter in the math italic beside it.
 */
const hued = (hue: Beat['hue'], x: number, from: number, to: number, letter: string, sub = ''): VNode => (
  <g>
    {dim(x, from, to, `${PENS[hue].line} stroke-2`, PENS[hue].dot)}
    <text class='fill-ink' dy='0.32em' style={{ ...MATH, fontSize: 'var(--tm-text-21)' }} text-anchor='end' x={svg.fmt(x - 9)} y={svg.fmt((from + to) / 2)}>
      {letter}{sub ? <tspan dy='4' style={{ fontSize: 'var(--tm-text-13)' }}>{sub}</tspan> : null}
    </text>
  </g>
)

/**
 * The height `h` in its own tone with its serif letter, as the network page's
 * chain draws it.
 */
const toned = (x: number, from: number, to: number): VNode => (
  <g class={tone('h')}>
    {dim(x, from, to, 'tr-known', 'tr-arrow')}
    <text class='tr-serif' dy='0.32em' text-anchor='end' x={svg.fmt(x - 10)} y={svg.fmt((from + to) / 2)}>h</text>
  </g>
)

/**
 * The fold across the column, named from `start`, the words shortened where
 * the full ones would run past the edge.
 */
function foldOf(g: Geo, narrow: boolean): VNode[] {
  const { c, xe } = g
  const start = g.xf + 12
  const full  = `${m(c.folded, false)} left out, to scale above and below`
  const words = narrow || full.length * 7.6 > xe - 6 - start ? `${m(c.folded, false)} left out` : full
  const zig   = (y: number): string => svg.range(0, xe, 12).map((x, i) => `${i ? 'L' : 'M'}${svg.fmt(x)} ${svg.fmt(y + (i % 2 ? 2.5 : -2.5))}`).join('')
  return [
    <rect class='fill-raised' height={svg.fmt(c.foldB - c.foldA)} width={svg.fmt(xe)} x={0} y={svg.fmt(c.foldA)} />,
    <path class='pen-quiet stroke-1 fill-none' d={zig(c.foldA) + zig(c.foldB)} />,
    label(start, c.foldA - 7, words, 'start', 10)
  ]
}

/**
 * The classes of a surface, lit once the beat has reached it.
 */
const lit = (reached: boolean): string => `${reached ? 'opacity-100' : 'opacity-15'} motion-safe:transition-opacity`

/**
 * The surfaces the column stands on, the two ellipsoids and NAVD 88, each lit
 * once the beat has reached it.
 */
function surfaces(c: Column, xe: number, beat: number): VNode[] {
  return [
    <path class='pen-toronto-shown stroke-2' d={svg.level(c.yI, 0, xe)} />,
    label(xe - 6, c.yI - 8, 'ITRF2014 ellipsoid', 'end'),
    <g class={lit(beat >= 1)}>
      <path class='pen-seacaller-shown stroke-2' d={svg.level(c.yN, 0, xe)} />
      {label(xe - 6, c.yN + 16, 'NAD83(2011) ellipsoid', 'end')}
    </g>,
    <g class={lit(beat >= 2)}>
      <path class='tr-datum' d={svg.level(c.yD, 0, xe)} />
      {label(44, c.yD - 8, 'NAVD 88, GEOID18')}
    </g>
  ]
}

/**
 * The water across the column, rolling on along its waves while the site's
 * drawings play.
 */
function seaDrawn(g: Geo): VNode[] {
  const { c, xe } = g
  const level = waveAt(c.yW)
  const line  = svg.range(-24, xe + 4, 2).map((x, i) => `${i ? 'L' : 'M'}${svg.fmt(x)} ${svg.fmt(level(x))}`).join('')
  return [
    <clipPath id='climb-sea'><rect height={svg.fmt(g.H - c.yW + 20)} width={svg.fmt(xe)} y={svg.fmt(c.yW - 10)} /></clipPath>,
    <g clip-path='url(#climb-sea)'>
      <g class='motion-safe:buoy-rolls'>
        <path class='tr-sea' d={`${line}L${svg.fmt(xe + 4)} ${svg.fmt(g.H)}L-24 ${svg.fmt(g.H)}Z`} />
        <path class='tr-trace fill-none' d={line} />
      </g>
    </g>
  ]
}

/**
 * The four lengths of the climb on the geometry `g`, up to beat `b`, each one
 * surfacing in turn while `opening`, else only the beat at `b` surfacing again.
 */
function lengthsOf(g: Geo, b: number, opening: boolean): (VNode | null)[] {
  const { c } = g
  const parts = [
    hued('toronto', g.xs, c.yI, c.yW, 'h', 'E'),
    hued('seacaller', g.xf, c.yI, c.yN, 'Δ'),
    hued('cashmere', g.xf, c.yN, c.yD, 'N'),
    toned(g.xh, c.yD, c.yW)
  ]
  return parts.map((part, i) => i > b ? null : (
    <g class={opening || i === b ? SURFACES : ''} key={opening ? `k${i}` : i === b ? `now-${i}-${b}` : `k${i}-still`} style={at(opening ? i : 0)}>{part}</g>
  ))
}

/**
 * The gauge's name beside its deck, set on two lines where the drawing leaves
 * no room for one.
 */
const gaugeNamed = (x: number, deck: number, room: number): VNode[] =>
  x + 62 + 96 <= room
    ? [label(x + 70, deck + 52, 'Tide gauge')]
    : [label(x + 16, deck + 30, 'Tide'), label(x + 16, deck + 44, 'gauge')]

/**
 * The drawing of the climb on the geometry `g` at beat `b`, read aloud as
 * `said`: the satellite over the water, the four lengths, the surfaces, the
 * gauge, the fold, and the zero mark standing at the level the beat reads
 * from, its lengths surfacing in turn while `opening`.
 */
export function sceneOf(g: Geo, b: number, opening: boolean, narrow: boolean, said: string, id?: string): VNode {
  const { c } = g
  return (
    <svg aria-label={said} class={['tr', LOOK.drawing()]} id={id} role='img' viewBox={`0 0 ${svg.fmt(g.SW)} ${svg.fmt(g.H)}`}>
      {seaDrawn(g)}
      <g innerHTML={marks.swath([g.xc, 30], waveAt(c.yW), { nadir: 26, reach: 70 }).join('')} />
      {lengthsOf(g, b, opening)}
      {surfaces(c, g.xe, b)}
      <g innerHTML={marks.gauge({ deck: c.deck, reach: g.xe - g.xg, water: c.yW, x: g.xg }).join('')} />
      {g.xg + 60 < g.SW ? gaugeNamed(g.xg, c.deck, g.SW - 4) : null}
      {foldOf(g, narrow)}
      <g class='motion-safe:buoy-rides'><g innerHTML={marks.craft([0, 0])} transform={`translate(${svg.fmt(g.xc)} 26) scale(0.55)`} /></g>
      <g class={GLIDE} style={{ transform: `translate(0px, ${svg.fmt(zeroAt(c, b))}px)` }}>
        <path class='fill-ink' d='M0 -7L10 0L0 7Z' />
        {label(14, 18, 'Zero')}
      </g>
    </svg>
  )
}
