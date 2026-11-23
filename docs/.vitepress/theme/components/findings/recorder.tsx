import * as svg                                                 from '@tidemark/kit/drawing'
import { tv }                                                   from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent } from 'vue'

import { figure }       from '../../../lib/shared/common/lengths.ts'
import * as papers      from '../../../lib/shared/findings/paper.ts'
import * as predicted   from '../../../lib/shared/findings/predicted.ts'
import * as tides       from '../../../lib/shared/findings/tides.ts'
import { useTurn }      from './clock.ts'
import type { Reading } from './reading.ts'
import * as tidal       from './tidal.tsx'

/**
 * The parts of the paper: the traces behind and ahead of the pen, the scale
 * and its rules, and the pen with the marks at it.
 */
const PARTS = tv({
  slots: {
    ahead : 'veil-ink/5',
    base  : 'relative',
    bead  : 'fill-hue stroke-raised stroke-1',
    block : 'fill-hue',
    dot   : 'fill-ink stroke-raised stroke-1.5',
    label : 'absolute',
    less  : 'pen-ink stroke-1.1',
    named : 'fill-ink stroke-raised font-numerals text-11',
    paper : 'block cursor-grab outline-none focus-visible:focus-ring active:cursor-grabbing',
    pen   : 'pen-ink stroke-1.25',
    rule  : 'stroke-rule stroke-1',
    shade : 'veil-ink/12',
    tick  : 'font-numerals text-11',
    tide  : 'pen-ink stroke-1.75',
    to    : 'pen-quiet stroke-1.25',
    wave  : 'pen-hue stroke-1.5',
    zero  : 'stroke-quiet stroke-1'
  },

  variants: {
    tone: {
      ink   : { tick: 'fill-ink' },
      quiet : { tick: 'fill-quiet' }
    }
  },

  defaultVariants: { tone: 'quiet' }
})()

/**
 * The blocks at the pen, the height each constituent adds stacked to the tide
 * and named in a paper tall enough, between two rules at nought and at the
 * tide.
 */
function blocks(paper: papers.Paper, checks: readonly tides.Checked[], compact: boolean, lit?: tides.Wave): VNode[] {
  const left    = paper.pen + 10
  let   sum     = 0
  const stacked = checks.map((check, at) => {
    const [from, to]   = [paper.tide(sum), paper.tide(sum += predicted.heightOf(check, paper.hour))]
    const [tall, wave] = [Math.abs(to - from), tides.WAVES[at]!]
    const parted       = tall > 4
    return (
      <g class={tidal.fadedBut(lit, wave)} data-part='block' style={tidal.hued(wave)}>
        <rect
          class={PARTS.block()}
          height={svg.fmt(Math.max(1, tall - (parted ? 1.5 : 0)))}
          width={10}
          x={svg.fmt(left)}
          y={svg.fmt(Math.min(from, to) + (parted ? 0.75 : 0))}
        />
        {!compact && tall >= 13
          ? (
            <text
              class={PARTS.named()}
              dominant-baseline='middle'
              paint-order='stroke'
              stroke-linejoin='round'
              stroke-width={6}
              x={svg.fmt(left + 15)}
              y={svg.fmt((from + to) / 2)}
            >
              {wave}
            </text>
          )
          : null}
      </g>
    )
  })
  return [
    ...stacked,
    ...[0, sum].map(height => <path class='pen-ink stroke-1' d={svg.level(paper.tide(height), paper.pen, left + 10)} />)
  ]
}

/**
 * The marks along the paper's foot, one every twelve hours, its words kept
 * clear of the pen's own and of either edge.
 */
function dayMarks({ bands, hour, left, pen, right, x }: papers.Paper): VNode[] {
  const { behind, span } = papers.PAPER
  return svg.range(Math.ceil((hour - span * behind) / 12) * 12, hour + span * (1 - behind), 12).map(mark => {
    const at    = x(mark)
    const clear = at > left + 22 && at < right - 22 && Math.abs(at - pen) > 40
    return (
      <g>
        <path class={PARTS.rule()} d={svg.plumb(at, bands.tide.top, bands.foot)} />
        {clear
          ? (
            <text class={PARTS.tick()} text-anchor='middle' x={svg.fmt(at)} y={bands.tall - 2}>
              {mark % 24 === 0 ? `DAY ${mark / 24 + 1}` : 'NOON'}
            </text>
          )
          : null}
      </g>
    )
  })
}

/**
 * The tide and the fit's less NOAA's as the pen draws them, behind each
 * constituent's own trace, ink behind the pen and dashes ahead of it, cut off
 * where the scale starts.
 */
function drawn(paper: papers.Paper, traces: papers.Traces, lit?: tides.Wave): VNode {
  const { bands, left, pen, right } = paper

  const inner = right - left - 1
  const tide  = papers.runOf(traces.tide, paper, paper.tide)
  const less  = papers.runOf(traces.less, paper, paper.less)
  return (
    <svg height={bands.tall} viewBox={`${left + 1} 0 ${inner} ${bands.tall}`} width={inner} x={left + 1}>
      {dayMarks(paper)}
      {traces.waves.map((trace, at) => {
        const wave              = tides.WAVES[at]!
        const { ahead, behind } = papers.runOf(trace, paper, paper.wave)
        return (
          <g class={tidal.fadedBut(lit, wave)} data-part='trace' style={tidal.hued(wave)}>
            <path class={PARTS.wave()} d={behind} />
            <path class='pen-hue stroke-1' d={ahead} stroke-dasharray='2 4' />
          </g>
        )
      })}
      <path class={PARTS.tide()} d={tide.behind} data-part='tide' />
      <path class={PARTS.to()} d={tide.ahead} stroke-dasharray='3 4' />
      <path
        class={PARTS.shade()}
        d={`${less.behind} L${svg.xy([pen, paper.less(0)])} L${svg.xy([left, paper.less(0)])} Z`}
      />
      <path class={PARTS.less()} d={less.behind} data-part='less' />
    </svg>
  )
}

/**
 * The pen over its blocks, with a bead where it stands on each trace.
 */
function penned(paper: papers.Paper, station: string, compact: boolean, lit?: tides.Wave): VNode[] {
  const { bands, hour, pen } = paper

  const checks = predicted.checksAt(station)
  const at     = svg.fmt(pen)
  return [
    <path class={PARTS.pen()} d={svg.plumb(pen, bands.tide.top - 4, bands.foot)} />,
    ...blocks(paper, checks, compact, lit),
    ...checks.map((check, index) => {
      const wave = tides.WAVES[index]!
      const y    = paper.wave(predicted.heightOf(check, hour))
      return (
        <circle
          class={[PARTS.bead(), tidal.fadedBut(lit, wave)]}
          cx={at}
          cy={svg.fmt(y)}
          r={3}
          style={tidal.hued(wave)}
        />
      )
    }),
    <circle class={PARTS.dot()} cx={at} cy={svg.fmt(paper.tide(predicted.tideAt(hour, station)))} r={4.5} />,
    <circle class={PARTS.dot()} cx={at} cy={svg.fmt(paper.less(predicted.missAt(hour, station)))} r={3.5} />,
    <text class={PARTS.tick({ tone: 'ink' })} text-anchor='middle' x={at} y={bands.tall - 2}>NOW</text>
  ]
}

/**
 * The ground a paper is drawn on, the hours ahead of the pen washed and each
 * band ruled at nought, the tide's at each figure of its scale and the last at
 * the most the fit's tide ever stands from NOAA's.
 */
function ruled(paper: papers.Paper, most: number): VNode[] {
  const { bands, left, pen, right } = paper
  return [
    <rect
      class={PARTS.ahead()}
      height={bands.foot - bands.tide.top + 4}
      width={svg.fmt(right - pen)}
      x={svg.fmt(pen)}
      y={bands.tide.top - 4}
    />,
    ...papers.scaleOf(paper.tall).map(each => <path class={PARTS.rule()} d={svg.level(paper.tide(each), left, right)} />),
    <path class={PARTS.rule()} d={svg.level(paper.wave(0), left, right)} />,
    <path class={PARTS.zero()} d={svg.level(paper.less(0), left, right)} />,
    ...[-most, most].map(each => (
      <path
        class='stroke-ink stroke-1'
        d={svg.level(paper.less(each), left, right)}
        data-part='most'
        stroke-dasharray='2 3'
      />
    ))
  ]
}

/**
 * The figures of a paper's scale.
 */
const scaled = (paper: papers.Paper, most: number): VNode[] => [
  ...papers.scaleOf(paper.tall).map(each => ticked(paper, each, paper.tide(each))),
  ticked(paper, 0, paper.wave(0)),
  ...[-most, most].map(each => ticked(paper, each, paper.less(each), 'ink'))
]

/**
 * A figure of the scale, set against the paper's left edge.
 */
const ticked = ({ left }: papers.Paper, value: number, y: number, tone: 'ink' | 'quiet' = 'quiet'): VNode => (
  <text class={PARTS.tick({ tone })} dominant-baseline='middle' text-anchor='end' x={left - 4} y={svg.fmt(y)}>
    {figure(value, { places: 0, signed: value !== 0 })}
  </text>
)

/**
 * What each band draws, on a chip at its head.
 */
const titled = ({ bands, left }: papers.Paper, compact: boolean): VNode[] => ([
  [bands.tide, 'Tide, cm'],
  [bands.wave, 'Each wave, cm'],
  [bands.less, compact ? 'Fit − NOAA, mm' : 'Fit less NOAA, mm']
] as const).map(([{ top }, words]) => (
  <span class={[PARTS.label(), tidal.CHIP({ tone: 'quiet' })]} style={{ left: `${left}px`, top: `${top - 31}px` }}>
    {words}
  </span>
))

/**
 * The tide at the station picked as a recorder draws it, the fit's tide with
 * the height each constituent adds stacked at the pen, each constituent's own
 * trace beneath, and the fit's tide less NOAA's at the foot under lines at the
 * most it reaches over a lunar month. A drag of the paper or the arrow keys
 * hold the clock and turn it.
 */
export const Recorder = defineComponent({
  name  : 'Recorder',
  props : {
    compact : { type: Boolean },
    reading : { required: true, type: Object as PropType<Reading> },
    width   : { required: true, type: Number }
  },

  setup(props) {
    const { clock, lighting, station } = props.reading

    const grip   = useTurn(clock, station, () => props.width)
    const from   = computed(() => papers.fromOf(clock.hour.value))
    const traces = computed(() => papers.tracesOf(station.value, from.value))
    return () => {
      const { compact, width } = props
      const lit                = lighting.lit.value
      const { most }           = predicted.MONTHS[station.value]!
      const paper              = papers.paperOf(station.value, clock.hour.value, width, compact)
      const { tall }           = paper.bands
      return (
        <div class={PARTS.base()}>
          <svg
            {...grip.slider}
            {...grip.track}
            class={PARTS.paper()}
            height={tall}
            viewBox={`0 0 ${width} ${tall}`}
            width={width}
          >
            {ruled(paper, most)}
            {drawn(paper, traces.value, lit)}
            {scaled(paper, most)}
            {penned(paper, station.value, compact, lit)}
          </svg>
          {titled(paper, compact)}
        </div>
      )
    }
  }
})
