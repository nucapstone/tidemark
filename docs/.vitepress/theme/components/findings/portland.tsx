import { WORDS }                                     from '@tidemark/kit/chrome'
import * as svg                                      from '@tidemark/kit/drawing'
import { extent, ticks }                             from 'd3-array'
import { type Ref, type VNode, defineComponent, ref, shallowRef } from 'vue'

import { centimeters, figure }   from '../../../lib/shared/common/lengths.ts'
import * as gauges               from '../../../lib/shared/findings/gauges.ts'
import * as found                from '../../../lib/shared/findings/traces.ts'
import { useFigure }             from '../../shared/cards.tsx'
import { inDrawing, screenedAt } from '../../shared/drawn.tsx'
import * as figured              from './figure.tsx'
import { passesTable }           from './pass.tsx'

type Layout = 'mid' | 'narrow' | 'wide'
type Three  = readonly [narrow: number, mid: number, wide: number]

/**
 * Portland's passes, oldest first, and the offset and spread of those the
 * screen keeps.
 */
const ONE    = gauges.tracedOf(found.PORTLAND)
const PASSES = ONE.passes
const KEPT   = PASSES.filter(trace => !trace.screened)
const OFFSET = found.offsetOf(PASSES)
const SPREAD = found.spreadOf(found.keptOf(PASSES))
const UPPER  = OFFSET + SPREAD.mad
const LOWER  = OFFSET - SPREAD.mad

const DAY    = 864e5
const FIRST  = Date.parse(PASSES[0]!.time) - 25 * DAY
const LAST   = Date.parse(PASSES.at(-1)!.time) + 25 * DAY
const DATE   = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
const MONTH  = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', year: 'numeric' })
const YEARS  = [...new Set(PASSES.map(trace => Number(trace.time.slice(0, 4))))]

/**
 * The reach of the tide's axis in centimeters, from the lowest level to the
 * highest level or height at any pass, and of the residuals' axis, in whole
 * centimeters either side of the surface.
 */
const [TIDE_LO, TIDE_HI] = extent(PASSES.flatMap(trace => [trace.level, trace.height])) as [number, number]
const GAP                = { high: 20, low: -6 } as const

/**
 * The most passes the window opens, and how wide the loupe's right gutter
 * runs, at each layout.
 */
const COUNTS: Three = [8, 14, 22]
const RUG: Three    = [36, 56, 84]

const timeOf   = (trace: found.Trace): number => Date.parse(trace.time)
const layoutOf = (width: number): Layout => width < 520 ? 'narrow' : width < 920 ? 'mid' : 'wide'
const pick     = (layout: Layout, [narrow, mid, wide]: Three): number =>
  layout === 'narrow' ? narrow : layout === 'mid' ? mid : wide
const scaleOf  = (lo: number, hi: number, top: number, bottom: number) => (value: number): number =>
  svg.lerp(bottom, top, (svg.clamp(value, lo, hi) - lo) / (hi - lo))

/**
 * The pass whose instant falls nearest `time`.
 */
const nearest = (time: number): number => PASSES.reduce(
  (best, trace, index) => Math.abs(timeOf(trace) - time) < Math.abs(timeOf(PASSES[best]!) - time) ? index : best,
  0
)

/**
 * Everything one frame of the drawing is laid out from, the window's passes
 * from `first`, and where each place along the tide, in the loupe, and in the
 * rug stands.
 */
interface Frame {
  readonly at        : (x: number) => number
  readonly count     : number
  readonly first     : number
  readonly gapY      : (value: number) => number
  readonly layout    : Layout
  readonly left      : number
  readonly lensB     : number
  readonly lensRight : number
  readonly lensT     : number
  readonly lensX     : (index: number) => number
  readonly right     : number
  readonly rugR      : number
  readonly tall      : number
  readonly tideH     : number
  readonly tideY     : (value: number) => number
  readonly wide      : number
  readonly x         : (time: number) => number
}

/**
 * Lays the drawing out across `width` pixels with the window's first pass at
 * index `start`, or on the latest passes where none is given.
 */
function frameOf(width: number, start: number | null): Frame {
  const wide      = Math.max(width, 280)
  const layout    = layoutOf(wide)
  const count     = Math.min(pick(layout, COUNTS), PASSES.length)
  const first     = svg.clamp(start ?? PASSES.length - count, 0, PASSES.length - count)
  const left      = layout === 'narrow' ? 48 : 56
  const right     = wide - 4
  const tideH     = pick(layout, [130, 160, 180])
  const lensT     = tideH + (layout === 'narrow' ? 72 : 88)
  const lensB     = lensT + pick(layout, [190, 210, 230])
  const lensRight = right - pick(layout, RUG)
  const slot      = (lensRight - left) / count
  return {
    at      : px => FIRST + (px - left) / (right - left) * (LAST - FIRST),
    count,
    first,
    gapY    : scaleOf(GAP.low, GAP.high, lensT + 8, lensB - 8),
    layout,
    left,
    lensB,
    lensRight,
    lensT,
    lensX   : index => left + slot * (index + 0.5),
    right,
    rugR    : lensRight + 8 + pick(layout, RUG) - 12,
    tall    : lensB + 30,
    tideH,
    tideY   : scaleOf(TIDE_LO, TIDE_HI, 28, tideH),
    wide,
    x       : time => svg.lerp(left, right, (time - FIRST) / (LAST - FIRST))
  }
}

/**
 * Draws the tide's gridlines with each level in meters, and each new year's
 * hairline with its year.
 */
const tideRules = ({ left, right, tideH, tideY, x }: Frame): VNode[] => [
  ...ticks(TIDE_LO, TIDE_HI, 4).map(level => (
    <g>
      <path class='pen-grid stroke-1' d={svg.level(tideY(level), left, right)} />
      <text class='fill-quiet font-numerals text-11' text-anchor='end' x={left - 6} y={svg.fmt(tideY(level) + 4)}>
        {`${figure(level / 100, { places: 1, signed: true, trimmed: true })} m`}
      </text>
    </g>
  )),
  ...YEARS.slice(1).map(year => (
    <g>
      <path class='pen-grid stroke-1' d={svg.plumb(x(Date.UTC(year, 0, 1)), 4, tideH + 4)} />
      <text class='fill-quiet font-numerals text-11' x={svg.fmt(x(Date.UTC(year, 0, 1)) + 4)} y={16}>{year}</text>
    </g>
  ))
]

/**
 * Draws the tide at every pass, a window on it whose passes each run a thread
 * down to their place in the loupe below, ruled every centimeter, each kept
 * pass a pill about its reading, the whole record a rug down the loupe's
 * right edge, and the offset and the band of the spread across all of it.
 * Every mark in the loupe is one element as the window moves, so each slides
 * with it, and the pass `reached` stands lit.
 */
function drawn(frame: Frame, reached: found.Trace | undefined): VNode[] {
  const { first, count, gapY, left, lensB, lensRight, lensT, rugR, tideH, tideY, x } = frame
  const opened  = PASSES.slice(first, first + count)
  const surface = gapY(0)
  const tide    = PASSES.map((trace, index) => {
    const at = x(timeOf(trace))
    if (trace.screened) return screenedAt([at, tideY(trace.level)], 2.5)
    const lit = trace === reached
    return (
      <g class={index >= first && index < first + count ? '' : 'opacity-30'} key={trace.time}>
        <path class='pen-toronto-shown stroke-1' d={svg.plumb(at, tideY(trace.level), tideY(trace.height))} />
        <circle class={['fill-raised', lit ? 'stroke-seacaller-shown stroke-2' : 'stroke-celadon-shown stroke-1.5']}
          cx={svg.fmt(at)} cy={svg.fmt(tideY(trace.level))} r={lit ? 5 : 2.8} />
        <circle class='fill-toronto-shown' cx={svg.fmt(at)} cy={svg.fmt(tideY(trace.height))} r={1.3} />
      </g>
    )
  })
  const bend    = (tideH + lensT) / 2
  const threads = opened.map((trace, index) => {
    const [from, to] = [x(timeOf(trace)), frame.lensX(index)]
    return (
      <path class={['fill-none', trace === reached ? 'stroke-seacaller-shown stroke-2' : 'stroke-toronto-shown stroke-1 opacity-40']}
        d={`M${svg.fmt(from)} ${tideH + 6} C${svg.fmt(from)} ${svg.fmt(bend)} ${svg.fmt(to)} ${svg.fmt(bend)} ${svg.fmt(to)} ${lensT}`}
        key={trace.time} />
    )
  })
  const paper   = svg.range(GAP.low, GAP.high, 1).filter(value => value !== 0).map(value => (
    <path class={['pen-grid', value % 5 === 0 ? 'stroke-1' : 'stroke-0.75']} d={svg.level(gapY(value), left + 1, lensRight - 1)} />
  ))
  const pill    = Math.max(Math.min((lensRight - left) / count * 0.6, 22), 10)
  const lens    = opened.map((trace, index) => {
    const slide = { transform: figured.at(frame.lensX(index), 0) }
    if (trace.screened) {
      return <g class={figured.MOVE} key={trace.time} style={slide}>{screenedAt([0, gapY(Math.min(trace.residual, GAP.high))], 4)}</g>
    }
    const [up, down, head] = [gapY(trace.residual + trace.uncertainty), gapY(trace.residual - trace.uncertainty), gapY(trace.residual)]
    const lit              = trace === reached
    return (
      <g class={figured.MOVE} key={trace.time} style={slide}>
        {lit ? <path class='pen-seacaller-shown stroke-1.5' d={svg.plumb(0, lensT + 4, lensB - 4)} /> : null}
        <rect class='fill-toronto-shown opacity-35' height={svg.fmt(Math.max(down - up, pill))} rx={svg.fmt(pill / 2)}
          width={svg.fmt(pill)} x={svg.fmt(-pill / 2)} y={svg.fmt(Math.min(up, head - pill / 2))} />
        <path class='pen-toronto-shown stroke-1 opacity-45' d={svg.plumb(0, surface, head)} />
        <circle class='fill-raised stroke-celadon-shown stroke-1.5' cx={0} cy={svg.fmt(surface)} r={4} />
        <circle class='fill-toronto-shown' cx={0} cy={svg.fmt(head)} r={lit ? 5 : 3.4} />
      </g>
    )
  })
  const shown = new Set(opened)
  const rug   = KEPT.map(trace => (
    <path class={shown.has(trace) ? 'pen-toronto-shown stroke-2' : 'pen-quiet stroke-1 opacity-45'}
      d={svg.level(gapY(svg.clamp(trace.residual, GAP.low, GAP.high)), lensRight + 8, rugR)} />
  ))
  const [firstTime, lastTime] = [timeOf(opened[0]!), timeOf(opened.at(-1)!)]
  const words = frame.layout === 'narrow'
  return [
    ...tideRules(frame),
    <g>{threads}</g>,
    <rect class='fill-transparent pen-toronto-shown stroke-1' height={tideH - 16} rx={4} width={svg.fmt(x(lastTime) - x(firstTime) + 10)}
      x={0} y={22} style={{ transform: figured.at(x(firstTime) - 5, 0) }} />,
    ...tide,
    <rect class='fill-raised pen-grid stroke-1' height={lensB - lensT} rx={6} width={svg.fmt(frame.right - left)} x={left} y={lensT} />,
    ...paper,
    <rect class='fill-toronto-shown opacity-12' height={svg.fmt(gapY(LOWER) - gapY(UPPER))} width={svg.fmt(frame.right - left)}
      x={left} y={svg.fmt(gapY(UPPER))} />,
    <text class='fill-quiet font-numerals text-11' text-anchor='end' x={rugR} y={frame.tall - 8}>{words ? 'ALL' : 'ALL PASSES'}</text>,
    <path class='pen-grid stroke-1' d={svg.plumb(lensRight + 2, lensT + 1, lensB - 1)} />,
    <g>{rug}</g>,
    <path class='pen-toronto-shown stroke-1.5 dash-guide' d={svg.level(gapY(OFFSET), left, frame.right)} />,
    <path class='pen-celadon-shown stroke-2' d={svg.level(surface, left, frame.right)} />,
    <text class='fill-quiet font-numerals text-11' text-anchor='end' x={left - 6} y={svg.fmt(gapY(GAP.high) + 4)}>+20 cm</text>,
    <text class='fill-toronto-shown font-numerals text-12' text-anchor='end' x={left - 6} y={svg.fmt(gapY(OFFSET) + 4)}>SWOT</text>,
    <text class='fill-celadon-text font-numerals text-12' text-anchor='end' x={left - 6} y={svg.fmt(surface + 4)}>NOAA</text>,
    <g>{lens}</g>,
    <text class='fill-quiet font-numerals text-11' x={left} y={frame.tall - 8}>{MONTH.format(firstTime)}</text>,
    <text class='fill-quiet font-numerals text-11' text-anchor='end' x={lensRight} y={frame.tall - 8}>{MONTH.format(lastTime)}</text>
  ]
}

/**
 * Writes a level on NAVD 88 in meters.
 */
const meters = (value: number): string => `${figure(value / 100, { places: 2, signed: true })} m`

/**
 * Reads out the pass reached, or how to reach one.
 */
function readout(trace: found.Trace | undefined): string {
  if (!trace) {
    return 'Drag along the tide, or move to it with the Tab key and step with the arrow keys, to open other passes; point at one below to read it.'
  }
  const day = DATE.format(timeOf(trace))
  return trace.screened
    ? `${day}: NOAA at ${meters(trace.level)}, a pass the screen sets aside`
    : `${day}: NOAA at ${meters(trace.level)}, SWOT ${centimeters(trace.residual, { signed: true })} from it`
}

/**
 * Binds the drag along the tide, the arrow, Home, End, and page keys that step
 * the pass the keyboard stands on and carry the window to it, and pointing at
 * a pass in the loupe, to the passes `frame` opens.
 */
function eventsOf(
  frame   : Frame,
  start   : Ref<number | null>,
  cursor  : Ref<number | null>,
  pointed : Ref<found.Trace | undefined>
): Record<string, unknown> {
  const { count, first } = frame
  const place = (event: PointerEvent): [number, number] =>
    inDrawing((event.currentTarget as Element).querySelector('svg') ?? undefined, event)
  const steps: Readonly<Record<string, number>> =
    { ArrowLeft: -1, ArrowRight: 1, End: PASSES.length, Home: -PASSES.length, PageDown: count, PageUp: -count }
  return {
    onBlur       : () => { cursor.value = null },
    onKeydown    : (event: KeyboardEvent) => {
      const step = steps[event.key]
      if (step === undefined) return
      event.preventDefault()
      const to = svg.clamp((cursor.value ?? (step < 0 ? first + count : first - 1)) + step, 0, PASSES.length - 1)
      cursor.value = to
      start.value  = to < first ? to : to >= first + count ? to - count + 1 : first
    },
    onPointerdown: (event: PointerEvent) => {
      const [x, y] = place(event)
      if (y > frame.tideH + 20) return
      ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
      start.value = svg.clamp(nearest(frame.at(x)) - Math.floor(count / 2), 0, PASSES.length - count)
    },
    onPointerleave: () => { pointed.value = undefined },
    onPointermove : (event: PointerEvent) => {
      const [x, y] = place(event)
      if ((event.currentTarget as Element).hasPointerCapture?.(event.pointerId)) {
        start.value = svg.clamp(nearest(frame.at(x)) - Math.floor(count / 2), 0, PASSES.length - count)
        return
      }
      const index   = Math.floor((x - frame.left) / ((frame.lensRight - frame.left) / count))
      pointed.value = y > frame.lensT && y < frame.lensB && index >= 0 && index < count ? PASSES[first + index] : undefined
    }
  }
}

/**
 * Draws Portland's NOAA level at each pass and the height SWOT gives there,
 * a window a reader drags along the tide, or steps with the arrow keys,
 * opening the passes whose residuals the loupe beneath draws in centimeters
 * about the gauge, each barred by its height's uncertainty, over the band of
 * half the kept passes, the offset, and a rug of every kept pass, led by the
 * offset and its spread and followed by every value folded shut as a table.
 */
export const PortlandPasses = defineComponent({
  name  : 'PortlandPasses',
  slots : WORDS,

  setup(_, { slots }) {
    const column  = useFigure()
    const start   = ref<number | null>(null)
    const cursor  = ref<number | null>(null)
    const pointed = shallowRef<found.Trace>()
    return () => {
      const frame   = frameOf(column.width(), start.value)
      const reached = pointed.value ?? (cursor.value === null ? undefined : PASSES[cursor.value])
      return (
        <div>
          {slots.default?.()}
          {figured.figureOf(column, 'portland-passes', [
            figured.head(column, figured.readout(
              OFFSET,
              [`Offset, the median of ${KEPT.length} kept passes`, `Half of them within ±${centimeters(SPREAD.mad)}`],
              column,
              'text-link'
            )),
            figured.cardOf(
              'NOAA’s level, and SWOT less NOAA',
              `${frame.count} of ${PASSES.length} passes`,
              <div aria-label={`The tide at ${ONE.name}; the arrow keys step through its passes`}
                class='relative min-w-0 cursor-ew-resize touch-pan-y rounded-6 focus-visible:focus-ring' role='group' tabindex={0}
                {...eventsOf(frame, start, cursor, pointed)}>
                <svg aria-label={`${ONE.name}’s tide at every pass, and ${frame.count} passes opened in centimeters below it`}
                  class='block h-auto w-full select-none overflow-visible' role='img' viewBox={`0 0 ${frame.wide} ${frame.tall}`}>
                  {drawn(frame, reached)}
                </svg>
              </div>,
              <p aria-live='polite' class='m-0 min-h-40 text-15/normal text-quiet tabular-nums'>{readout(reached)}</p>
            )
          ], () => passesTable(ONE))}
        </div>
      )
    }
  }
})
