import { WORDS }                                                  from '@tidemark/kit/chrome'
import * as svg                                                   from '@tidemark/kit/drawing'
import { ticks }                                                  from 'd3-array'
import { type Ref, type VNode, defineComponent, ref, shallowRef } from 'vue'

import { centimeters, figure }   from '../../../lib/shared/common/lengths.ts'
import { useFigure }             from '../../shared/cards.tsx'
import { inDrawing, screenedAt } from '../../shared/drawn.tsx'
import * as figured              from './figure.tsx'
import { passesTable }           from './pass.tsx'
import {
  DATE, GAP, KEPT, LOWER, MONTH, OFFSET, ONE, PASSES, SPREAD, TIDE_HI, TIDE_LO, UPPER, YEARS,
  type Frame, type Trace, bandOf, frameOf, nearest, timeOf
} from './portlandframe.ts'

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
 * Draws the band NOAA's hourly levels fill from their lowest to their highest
 * across each pixel of the tide.
 */
function hoursOf(frame: Frame): VNode {
  const { left, right, tideY } = frame
  const band = bandOf(frame)
  const bins = band.flatMap((bin, index) => bin
    ? [{ at: svg.fmt(svg.lerp(left, right, index / (band.length - 1))), hi: svg.fmt(tideY(bin[1])), lo: svg.fmt(tideY(bin[0])) }]
    : [])
  const d    = `M${bins.map(({ at, hi }) => `${at} ${hi}`).join('L')}L${bins.toReversed().map(({ at, lo }) => `${at} ${lo}`).join('L')}Z`
  return <path class='fill-celadon-shown opacity-35' d={d} />
}

/**
 * Draws the tide's gridlines and year hairlines, NOAA's hourly levels as a
 * band, a mark for every pass, a window on them, and a thread from each pass the window opens down to its
 * place in the loupe, the pass `reached`, where one is, lit.
 */
function tideOf(frame: Frame, reached: Trace | undefined): VNode[] {
  const { first, count, lensT, opened, span: [firstTime, lastTime], tideH, tideY, x } = frame
  const tide = PASSES.map((trace, index) => {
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
  return [
    ...tideRules(frame),
    hoursOf(frame),
    <g>{threads}</g>,
    <rect class='fill-transparent pen-toronto-shown stroke-1' height={tideH - 16} rx={4} width={svg.fmt(x(lastTime) - x(firstTime) + 10)}
      x={0} y={22} style={{ transform: figured.at(x(firstTime) - 5, 0) }} />,
    ...tide
  ]
}

/**
 * Draws each pass the window opens in the loupe, a pill about its reading, a
 * thread up to the surface, and a ring on the surface, as one element that
 * slides with the window, the pass `reached` lit.
 */
function lensOf(frame: Frame, reached: Trace | undefined): VNode[] {
  const { gapY, lensB, lensT, opened, slot } = frame
  const surface = gapY(0)
  const pill    = Math.max(Math.min(slot * 0.6, 22), 10)
  return opened.map((trace, index) => {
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
}

/**
 * Draws a tick down the loupe's right edge for each kept pass, the passes the
 * window opens in a heavier line.
 */
function rugOf(frame: Frame): VNode[] {
  const { gapY, lensRight, opened, rugR } = frame
  const shown = new Set(opened)
  return KEPT.map(trace => (
    <path class={shown.has(trace) ? 'pen-toronto-shown stroke-2' : 'pen-quiet stroke-1 opacity-45'}
      d={svg.level(gapY(svg.clamp(trace.residual, GAP.low, GAP.high)), lensRight + 8, rugR)} />
  ))
}

/**
 * Draws the loupe, ruled every centimeter, the band of the spread and the
 * offset across all of it, and the rug of every kept pass.
 */
function loupeOf(frame: Frame, reached: Trace | undefined): VNode[] {
  const { gapY, left, lensB, lensRight, lensT, rugR, span: [firstTime, lastTime], tall } = frame
  const paper  = svg.range(GAP.low, GAP.high, 1).filter(value => value !== 0).map(value => (
    <path class={['pen-grid', value % 5 === 0 ? 'stroke-1' : 'stroke-0.75']} d={svg.level(gapY(value), left + 1, lensRight - 1)} />
  ))
  return [
    <rect class='fill-raised pen-grid stroke-1' height={lensB - lensT} rx={6} width={svg.fmt(frame.right - left)} x={left} y={lensT} />,
    ...paper,
    <rect class='fill-toronto-shown opacity-12' height={svg.fmt(gapY(LOWER) - gapY(UPPER))} width={svg.fmt(frame.right - left)}
      x={left} y={svg.fmt(gapY(UPPER))} />,
    <text class='fill-quiet font-numerals text-11' text-anchor='end' x={rugR} y={tall - 8}>{frame.layout === 'narrow' ? 'ALL' : 'ALL PASSES'}</text>,
    <path class='pen-grid stroke-1' d={svg.plumb(lensRight + 2, lensT + 1, lensB - 1)} />,
    <g>{rugOf(frame)}</g>,
    <path class='pen-toronto-shown stroke-1.5 dash-guide' d={svg.level(gapY(OFFSET), left, frame.right)} />,
    <path class='pen-celadon-shown stroke-2' d={svg.level(gapY(0), left, frame.right)} />,
    <text class='fill-quiet font-numerals text-11' text-anchor='end' x={left - 6} y={svg.fmt(gapY(GAP.high) + 4)}>{`+${GAP.high} cm`}</text>,
    <text class='fill-toronto-shown font-numerals text-12' text-anchor='end' x={left - 6} y={svg.fmt(gapY(OFFSET) + 4)}>SWOT</text>,
    <text class='fill-celadon-text font-numerals text-12' text-anchor='end' x={left - 6} y={svg.fmt(gapY(0) + 4)}>NOAA</text>,
    <g>{lensOf(frame, reached)}</g>,
    <text class='fill-quiet font-numerals text-11' x={left} y={tall - 8}>{MONTH.format(firstTime)}</text>,
    <text class='fill-quiet font-numerals text-11' text-anchor='end' x={lensRight} y={tall - 8}>{MONTH.format(lastTime)}</text>
  ]
}

/**
 * Writes a level on NAVD 88 in meters.
 */
const meters = (value: number): string => `${figure(value / 100, { places: 2, signed: true })} m`

/**
 * Reads out the pass reached, or how to reach one.
 */
function readout(trace: Trace | undefined): string {
  if (!trace) {
    return 'Drag along the tide, or move to it with the Tab key and step with the arrow keys, to open other passes; point at one below to read it.'
  }
  const day = DATE.format(timeOf(trace))
  return trace.screened
    ? `${day}: NOAA at ${meters(trace.level)}, a pass the screen sets aside`
    : `${day}: NOAA at ${meters(trace.level)}, SWOT ${centimeters(trace.residual, { signed: true })} from it`
}

/**
 * Where a pointer event falls in the drawing beneath its target.
 */
const place = (event: PointerEvent) =>
  inDrawing((event.currentTarget as Element).querySelector('svg') ?? undefined, event)

/**
 * Binds the drag along the tide, the arrow, Home, End, and page keys that step
 * the pass the keyboard stands on and carry the window to it, and pointing at
 * a pass in the loupe, to the passes `frame` opens.
 */
function eventsOf(
  frame   : Frame,
  start   : Ref<number | null>,
  cursor  : Ref<number | null>,
  pointed : Ref<Trace | undefined>
): Record<string, unknown> {
  const { count, first } = frame
  const centerOn = (x: number): void => {
    cursor.value = null
    start.value  =svg.clamp(nearest(frame.at(x)) - Math.floor(count / 2), 0, PASSES.length - count)
  }
  const steps: Readonly<Record<string, number>> =
    { ArrowLeft: -1, ArrowRight: 1, End: PASSES.length, Home: -PASSES.length, PageDown: count, PageUp: -count }
  return {
    onBlur       : () => { cursor.value = null },
    onKeydown    : (event: KeyboardEvent) => {
      const step = steps[event.key]
      if (step === undefined || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      const to = svg.clamp((cursor.value ?? (step < 0 ? first + count : first - 1)) + step, 0, PASSES.length - 1)
      cursor.value = to
      start.value  = to < first ? to : to >= first + count ? to - count + 1 : first
    },
    onPointerdown: (event: PointerEvent) => {
      const [x, y] = place(event)
      if (y > frame.tideH + 20) return
      ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
      centerOn(x)
    },
    onPointerleave: () => { pointed.value = undefined },
    onPointermove : (event: PointerEvent) => {
      const [x, y] = place(event)
      if ((event.currentTarget as Element).hasPointerCapture?.(event.pointerId)) {
        centerOn(x)
        return
      }
      const index   = Math.floor((x - frame.left) / frame.slot)
      pointed.value = y > frame.lensT && y < frame.lensB && index >= 0 && index < count ? PASSES[first + index] : undefined
    }
  }
}

/**
 * Draws Portland's NOAA level hour by hour and the height SWOT gives at each
 * pass, a window a reader drags along the tide, or steps with the arrow keys,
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
    const pointed = shallowRef<Trace>()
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
              <div aria-label={`The tide at ${ONE.name}; the arrow, Home, End, and page keys step through its passes`}
                class='relative min-w-0 cursor-ew-resize touch-pan-y rounded-6 focus-visible:focus-ring' role='group' tabindex={0}
                {...eventsOf(frame, start, cursor, pointed)}>
                <svg aria-label={`${ONE.name}’s tide hour by hour with every pass, and ${frame.count} passes opened in centimeters below it`}
                  class='block h-auto w-full select-none overflow-visible' role='img' viewBox={`0 0 ${frame.wide} ${frame.tall}`}>
                  {[...tideOf(frame, reached), ...loupeOf(frame, reached)]}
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
