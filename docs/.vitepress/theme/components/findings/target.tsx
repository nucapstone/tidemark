import type { Lighting }                   from '@tidemark/kit/chrome'
import * as svg                            from '@tidemark/kit/drawing'
import { tv }                              from 'tailwind-variants/lite'
import type { FunctionalComponent, VNode } from 'vue'

import * as records  from '../../../lib/shared/findings/records.ts'
import type { Wave } from '../../../lib/shared/findings/tides.ts'
import type { Hits } from './hits.ts'
import * as tidal    from './tidal.tsx'

interface Large {
  readonly gauge    : records.Gauge
  readonly ghost    : records.Departures | null
  readonly hits     : Hits
  readonly lighting : Lighting<Wave>
  readonly named    : boolean
  readonly radius   : number
}

interface Small {
  readonly hits : Hits
  readonly lit? : Wave
  readonly size : number
}

/**
 * How a target is drawn, its radius, the hits it lays and the dashed ones
 * beneath them, the wave a reader reaches, and whether it is the large one.
 */
interface Target {
  readonly departures : records.Departures
  readonly ghost?     : records.Departures | null
  readonly large?     : boolean
  readonly lit?       : Wave
  readonly radius     : number
}

/**
 * The share of the ink each band is filled with, from the corner out to the
 * edge.
 */
const BANDS = [0.05, 0.04, 0.03, 0.03] as const
/**
 * Where the large target stands in its drawing: the gutters its figures and its
 * axes take, the width of its names, and how far apart they stand.
 */
const LARGE = { above: 24, bare: 12, below: 36, gap: 30, left: 34, names: 180, right: 6, words: 22 } as const
/**
 * The parts of a target: its bands, rings, axes, and hits, the names of the
 * large one's, and its scale.
 */
const PARTS = tv({
  slots: {
    axis   : 'pen-quiet stroke-1',
    band   : 'fill-ink',
    chip   : 'raised-fill-hue/14 stroked-hue/45 stroke-1 group-focus-visible:stroke-link',
    drawn  : 'block max-w-none overflow-visible',
    figure : 'fill-quiet font-numerals text-11',
    ghost  : 'pen-hue stroke-1.25',
    hit    : 'fill-hue stroke-raised motion-safe:duration-hover',
    leader : 'pen-hue stroke-0.9',
    name   : 'group outline-none',
    ring   : 'pen-rule',
    scale  : 'fill-quiet stroke-raised font-numerals text-11',
    tile   : 'block overflow-visible',
    wave   : 'fill-ink font-title text-15'
  }
})()

/**
 * The quarter arc `radius` from the corner.
 */
const arc = (radius: number): string =>
  `M${svg.xy([0, -radius])} A${svg.fmt(radius)} ${svg.fmt(radius)} 0 0 1 ${svg.xy([radius, 0])}`

/**
 * The names of the five hits of a large target in a column right of it, each
 * joined to its hit by a fine leader and holding its two departures, one a
 * reader reaches lighting its wave on every target.
 */
function names(departures: records.Departures, lit: Wave | undefined, radius: number): VNode[] {
  const hits    = records.hitsOf(departures, radius)
  const heights = records.spaced(hits.map(({ at }) => at[1]), LARGE.gap, -radius + 16, -8)
  const left    = radius + LARGE.words
  return hits.map(({ at, wave }, index) => {
    const y    = heights[index]!
    const said = records.saidOf(departures, wave)
    return (
      <g class={tidal.fadedBut(lit, wave, 'opacity-35')} style={tidal.hued(wave)}>
        <path class={PARTS.leader()} d={svg.trail([[at[0] + 7, at[1]], [left - 6, y - 4]])} />
        <g
          aria-label={`${wave}, ${said.join(', ')}`}
          class={PARTS.name()}
          data-entry={wave}
          data-part='name'
          role='img'
          tabindex={0}
        >
          <rect class='fill-transparent' height={28} width={150} x={left - 4} y={svg.fmt(y - 18)} />
          <rect class={PARTS.chip()} height={22} rx={11} width={34} x={left - 4} y={svg.fmt(y - 16)} />
          <text class={PARTS.wave()} x={left + 3} y={svg.fmt(y)}>{wave}</text>
          <text class={PARTS.figure()} x={left + 40} y={svg.fmt(y)}>{said.join(' · ')}</text>
        </g>
      </g>
    )
  })
}

/**
 * A quarter target, its corner at the origin, its bands in the ink's lightest
 * shares, its rings at the departures it rules, and each wave a dot in its own
 * hue over the dashed ring of the hit laid beneath.
 */
function quarter({ departures, ghost = null, large = false, lit, radius }: Target): VNode {
  const dot = large ? 5.5 : Math.max(2.6, radius / 19)
  return (
    <g>
      {[...records.RINGS, records.REACH].map((ring, at) => (
        <path class={PARTS.band()} d={sector(records.outOf(ring, radius))} fill-opacity={BANDS[at]} />
      ))}
      {records.RINGS.map(ring => (
        <path class={PARTS.ring()} d={arc(records.outOf(ring, radius))} stroke-width={large ? 1 : 0.75} />
      ))}
      <path class={PARTS.ring()} d={arc(radius)} stroke-width={1} />
      <path class={PARTS.axis()} d={`${svg.plumb(0, 0, -radius)} ${svg.level(0, 0, radius)}`} />
      {ghost
        ? records.hitsOf(ghost, radius).map(({ at: [x, y], wave }) => (
          <circle
            class={PARTS.ghost()}
            cx={svg.fmt(x)}
            cy={svg.fmt(y)}
            data-part='ghost'
            r={svg.fmt(dot)}
            stroke-dasharray='2 2'
            style={tidal.hued(wave)}
          />
        ))
        : null}
      <circle class='fill-ink' cx={0} cy={0} r={large ? 3.5 : 1.75} />
      {records.hitsOf(departures, radius).map(({ at: [x, y], wave }) => (
        <circle
          class={['motion-safe:transition-[opacity,r]', PARTS.hit(), tidal.fadedBut(lit, wave)]}
          cx={svg.fmt(x)}
          cy={svg.fmt(y)}
          data-part='hit'
          r={svg.fmt(lit === wave ? dot + 1.5 : dot)}
          stroke-width={large ? 1.5 : 1}
          style={tidal.hued(wave)}
        />
      ))}
    </g>
  )
}

/**
 * The large target's ring figures and the names of its two axes.
 */
const scale = (radius: number): VNode[] => [
  ...records.RINGS.flatMap(ring => {
    const out  = records.outOf(ring, radius)
    const halo = { ...tidal.HALO, 'class': PARTS.scale(), 'stroke-width': 4 }
    return [
      <text {...halo} text-anchor='end' x={-8} y={svg.fmt(-out + 4)}>{ring}</text>,
      <text {...halo} text-anchor='middle' x={svg.fmt(out)} y={17}>{ring}</text>
    ]
  }),
  <text class={PARTS.figure()} x={0} y={svg.fmt(-radius - 10)}>HEIGHT, MM ↑</text>,
  <text class={PARTS.figure()} text-anchor='end' x={svg.fmt(radius)} y={32}>TIMING, MIN →</text>
]

/**
 * The quarter disc reaching `radius` from the corner.
 */
const sector = (radius: number): string => `${arc(radius)} L0 0 Z`

/**
 * The width the large target takes beside its own radius, its gutters and,
 * where they are drawn, its names.
 */
export const besideOf = (named: boolean): number =>
  LARGE.left + LARGE.right + (named ? LARGE.names : LARGE.bare)

/**
 * The target of the gauge picked, its scale beside it and its hits named where
 * the layout leaves them room.
 */
export const LargeTarget: FunctionalComponent<Large> = ({ gauge, ghost, hits, lighting, named, radius }) => {
  const lit  = lighting.lit.value
  const tall = LARGE.above + radius + LARGE.below
  const wide = besideOf(named) + radius
  return (
    <svg
      aria-label={records.gaugeSaid(gauge)}
      class={PARTS.drawn()}
      height={tall}
      role='group'
      viewBox={`0 0 ${wide} ${tall}`}
      width={wide}
    >
      <g transform={`translate(${LARGE.left} ${LARGE.above + radius})`}>
        {quarter({ departures: hits.shown.value, ghost, large: true, lit, radius })}
        {scale(radius)}
        {named ? names(hits.shown.value, lit, radius) : null}
      </g>
    </svg>
  )
}

/**
 * The target a gauge's tile holds.
 */
export const SmallTarget: FunctionalComponent<Small> = ({ hits, lit, size }) => (
  <svg aria-hidden='true' class={PARTS.tile()} height={size} viewBox={`0 0 ${size} ${size}`} width={size}>
    <g transform={`translate(3 ${size - 3})`}>
      {quarter({ departures: hits.shown.value, lit, radius: size - 6 })}
    </g>
  </svg>
)
