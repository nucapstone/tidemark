import * as svg                         from '@tidemark/kit/drawing'
import type { CSSProperties, VNode } from 'vue'

import * as ridges                              from '../../../lib/shared/findings/ridges.ts'
import { LOOK }                                 from '../../shared/drawn.tsx'
import { biasChip, spreadChip }                 from './bars.tsx'
import { HELD, HOLLOW, CHIPS, MOVE, PARTS, WASH, plainOf, type Frame, type Tones } from './ridgeset.ts'
import { INK, QUIET }                           from './ridging.ts'

type Ridge = ridges.Ridge
type Group = (typeof ridges.GROUPS)[number]

/**
 * What one group's drawing reads of its geometry: the scale's mapping, each
 * ridge's baseline and points, the gauge of the group reached, and the
 * heights the rows' names, chips, and washes stand at above a baseline.
 */
interface Plot {
  readonly bases   : readonly number[]
  readonly chipTop : (base: number) => number
  readonly height  : number
  readonly mine    : Ridge | null
  readonly points  : readonly (readonly svg.Point[])[]
  readonly right   : number
  readonly rowTop  : (base: number) => number
  readonly written : (base: number) => number
  readonly x       : (value: number) => number
}

/**
 * A ridge in `tones`, its outline and the mark of its bias `pen` wide, drawn to keep its width at any height.
 */
const ridge = (frame: Frame, plot: Plot, gauge: Ridge, at: number, tones: Tones, pen: number): VNode[] => {
  const { bases, points, x } = plot
  const eased = frame.still ? 'none' : 'fill var(--tm-time-fade) var(--tm-glide), stroke var(--tm-time-fade) var(--tm-glide)'
  const mark  = svg.plumb(x(gauge.bias), bases[at]!, ridges.heightAt(points[at]!, x(gauge.bias)))
  return [
    <path d={ridges.areaOf(points[at]!, bases[at]!)} style={{ fill: tones.rest, transition: eased }} />,
    <path clip-path={`url(#${frame.id}-${gauge.station})`} d={ridges.areaOf(points[at]!, bases[at]!)} style={{ fill: tones.middle, transition: eased }} />,
    <path d={svg.trail(points[at]!)} fill='none' stroke-linejoin='round' stroke-width={pen} style={{ stroke: tones.line, transition: eased, vectorEffect: 'non-scaling-stroke' }} />,
    tones.bias === 'var(--tm-raised)' ? <path d={mark} stroke={INK} stroke-width={5} /> : null,
    <path d={mark} stroke={tones.bias} stroke-width={pen > 2 ? 2.4 : 2} />
  ].filter((each): each is VNode => each !== null)
}

/**
 * A group's head: its label and its count, scale, and passes cut, with the
 * names of the two chips' columns beneath it on a phone.
 */
const head = (frame: Frame, each: Group): VNode => {
  const cut   = ridges.cutIn(each)
  const range = `${ridges.bare(each.axis.from, 0)} to ${ridges.bare(each.axis.to, 0)} cm`
  const tail  = [range, cut ? `${cut} cut` : ''].filter(Boolean).join(' · ').replaceAll(' ', '\u00A0')
  const said  = `${each.gauges.length} gauges · ${each.key === 'far' ? 'own scale ' : ''}${tail}`
  const line  = <div class={PARTS.head()}><span class={PARTS.title()}>{each.label}</span><span class={PARTS.cap()}>{said}</span></div>
  return frame.is
    ? (
      <div class='grid gap-4'>
        {line}
        <div aria-hidden='true' class='relative h-18'>
          <span class={[PARTS.cap(), 'absolute w-82 text-center']} style={{ right: `${CHIPS.bias}px` }}>Bias</span>
          <span class={[PARTS.cap(), 'absolute w-74 text-center']} style={{ right: '0' }}>±SD</span>
        </div>
      </div>
    )
    : line
}

/**
 * Where `each`'s ridges stand in the layout: its scale's mapping, each
 * ridge's baseline and points, and the heights of the rows' parts.
 */
const plotOf = (frame: Frame, each: Group): Plot => {
  const { is, laid, on } = frame
  const right = frame.wide - laid.room
  const x     = ridges.xOn(each.axis, laid.name, right)
  const bases = [...each.gauges.keys()].map(at => laid.top + laid.lift + at * laid.row)
  const written = (base: number): number => is ? base - laid.lift - 15 : base - 4
  return {
    bases,
    chipTop : base => written(base) - (is ? 22 : 19),
    height  : laid.top + laid.lift + (each.gauges.length - 1) * laid.row + 8,
    mine    : on && each.gauges.includes(on) ? on : null,
    points  : each.gauges.map((gauge, at) => ridges.ridgePoints(gauge, x, bases[at]!, laid.lift)),
    right,
    rowTop  : base => is ? base - laid.row + 4 : base - laid.row + 9,
    written,
    x
  }
}

/**
 * The scale's ticks and names across a group's top, and the wash behind the
 * row of the gauge reached.
 */
const scaleOf = (frame: Frame, each: Group, plot: Plot): VNode[] => {
  const { x } = plot
  return [
    ...frame.is
      ? []
      : [
        <text class={LOOK.label()} text-anchor='middle' x={frame.wide - CHIPS.bias - 44} y={14}>BIAS</text>,
        <text class={LOOK.label()} text-anchor='middle' x={frame.wide - 37} y={14}>±SD</text>
      ],
    ...each.gauges.map((gauge, at) => (
      <rect key={`row-${gauge.station}`} fill={WASH.row} height={frame.laid.row - 2} rx={5} style={{ opacity: plot.mine === gauge ? 'var(--tm-opacity-100)' : 0, transition: frame.fade('opacity') }} width={frame.wide + 8} x={-4} y={plot.rowTop(plot.bases[at]!)} />
    )),
    ...each.axis.ticks.flatMap(value => [
      <path d={svg.plumb(x(value), 20, plot.height)} stroke={value === 0 ? QUIET : 'var(--tm-rule)'} stroke-width={1} />,
      <text class={LOOK.label()} text-anchor='middle' x={svg.fmt(x(value))} y={14}>{value > 0 ? `+${value}` : String(value)}</text>
    ])
  ]
}

/**
 * The ridges at rest, each in its own paint or in the hollow gray while
 * another gauge is reached, over the line it stands on.
 */
const backsOf = (frame: Frame, each: Group, plot: Plot): VNode[] =>
  each.gauges.map((gauge, at) => (
    <g aria-hidden='true' key={`ridge-${gauge.station}`}>
      <g data-base={plot.bases[at]!} data-part='back' data-station={gauge.station}>
        {ridge(frame, plot, gauge, at, frame.on && frame.on !== gauge ? HOLLOW : plainOf(gauge), 1.4)}
      </g>
      <path d={svg.level(plot.bases[at]!, frame.laid.name, plot.right)} stroke={QUIET} stroke-width={1} style={{ opacity: frame.on === gauge ? 0 : 'var(--tm-opacity-100)', transition: frame.fade('opacity') }} />
    </g>
  ))

/**
 * The ridges that come forward over the rest in the ink, each with the shade
 * under it, shown only where a spring raises one.
 */
const frontsOf = (frame: Frame, each: Group, plot: Plot): VNode[] =>
  each.gauges.map((gauge, at) => {
    const base = plot.bases[at]!
    const { x } = plot
    return (
      <g aria-hidden='true' key={`front-${gauge.station}`}>
        <ellipse cx={svg.fmt((x(gauge.q1) + x(gauge.q3)) / 2)} cy={base} data-base={base} data-part='shade' data-station={gauge.station} fill={INK} rx={svg.fmt((x(gauge.q3) - x(gauge.q1)) * 0.9 + 10)} ry={4} />
        <g data-base={base} data-part='front' data-station={gauge.station}>
          <path d={svg.trail(plot.points[at]!)} fill='none' stroke='var(--tm-raised)' stroke-linejoin='round' stroke-width={7} style={{ vectorEffect: 'non-scaling-stroke' }} />
          <path d={ridges.areaOf(plot.points[at]!, base)} fill='var(--tm-raised)' />
          {ridge(frame, plot, gauge, at, HELD, 2.6)}
          <path d={svg.level(base, frame.laid.name, plot.right)} stroke={HELD.line} stroke-width={2} style={{ vectorEffect: 'non-scaling-stroke' }} />
        </g>
      </g>
    )
  })

/**
 * The target a reader points at, taps, or tabs to for each gauge: its row, its
 * ridge's area, the ring the focus draws, and the name written over it.
 */
const targetsOf = (frame: Frame, each: Group, plot: Plot): VNode[] =>
  each.gauges.map((gauge, at) => {
    const base = plot.bases[at]!
    const lit  = frame.on === gauge
    const { laid, wide } = frame
    return (
      <g {...frame.reachable(gauge)} class='cursor-pointer outline-none' key={gauge.station}>
        <rect fill='transparent' height={laid.row} width={wide} x={0} y={base - laid.row + (frame.is ? 0 : 6)} />
        <path d={ridges.areaOf(plot.points[at]!, base)} fill='transparent' />
        <rect fill='none' height={laid.row - 1} rx={5} stroke={frame.ringed === gauge ? 'var(--tm-link)' : 'none'} stroke-width={2} width={wide + 8} x={-4} y={plot.rowTop(base) - 1} />
        <text class={['pointer-events-none font-numerals text-11 tracking-0.1 uppercase', lit ? 'font-800' : 'font-600']} paint-order={lit ? undefined : 'stroke'} stroke={lit ? undefined : 'var(--tm-raised)'} stroke-linejoin='round' stroke-width={lit ? undefined : 6} style={{ fill: lit ? INK : frame.on ? QUIET : INK }} x={0} y={plot.written(base)}>{gauge.short}</text>
      </g>
    )
  })

/**
 * The two chips of each row, laid over the drawing, the reached gauge's
 * lifted and the rest dimmed.
 */
const chipsOf = (frame: Frame, each: Group, plot: Plot): VNode[] =>
  each.gauges.flatMap((gauge, at) => {
    const lit: CSSProperties = {
      boxShadow  : frame.on === gauge ? '0 4px 12px rgb(0 0 0 / 0.22)' : '0 0 0 rgb(0 0 0 / 0)',
      opacity    : frame.on && frame.on !== gauge ? 0.55 : 'var(--tm-opacity-100)',
      transform  : frame.on === gauge && !frame.still ? `translateY(-${Math.min(4, MOVE.raise(frame.is))}px) scale(1.06)` : 'none',
      transition : frame.still ? 'none' : 'transform var(--tm-time-settle) var(--tm-glide), box-shadow var(--tm-time-settle) var(--tm-glide), opacity var(--tm-time-fade) var(--tm-glide)'
    }
    const top = `${plot.chipTop(plot.bases[at]!)}px`
    return [
      <span class='absolute inline-flex rounded-pill bg-raised' style={{ right: `${CHIPS.bias}px`, top, ...lit }}>{biasChip(gauge)}</span>,
      <span class='absolute inline-flex rounded-pill bg-raised' style={{ right: `${CHIPS.spread}px`, top, ...lit }}>{spreadChip(gauge)}</span>
    ]
  })

/**
 * One group: its head, and under it its ridges on its scale, each clipped to
 * its middle half for the paint it takes there.
 */
export const groupOf = (frame: Frame, each: Group): VNode => {
  const plot = plotOf(frame, each)
  return (
    <div class='grid gap-8' data-group={each.key}>
      {head(frame, each)}
      <div class='relative'>
        <svg aria-label={`${each.label}: each gauge's passes piled by residual`} class='block h-auto w-full overflow-visible' role='group' viewBox={`0 0 ${svg.fmt(frame.wide)} ${plot.height}`}>
          <defs>
            {each.gauges.map((gauge, at) => (
              <clipPath id={`${frame.id}-${gauge.station}`} key={gauge.station}>
                <rect height={frame.laid.lift + 4} width={svg.fmt(Math.max(0, plot.x(gauge.q3) - plot.x(gauge.q1)))} x={svg.fmt(plot.x(gauge.q1))} y={plot.bases[at]! - frame.laid.lift - 4} />
              </clipPath>
            ))}
          </defs>
          {scaleOf(frame, each, plot)}
          {backsOf(frame, each, plot)}
          {frontsOf(frame, each, plot)}
          {targetsOf(frame, each, plot)}
        </svg>
        <div aria-hidden='true' class='pointer-events-none absolute inset-0'>{chipsOf(frame, each, plot)}</div>
      </div>
    </div>
  )
}
