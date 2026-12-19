import { Slider }            from '@tidemark/kit/controls'
import * as svg              from '@tidemark/kit/drawing'
import { extent }            from 'd3-array'
import { type ComputedRef, type Ref, computed, ref, shallowRef } from 'vue'

import { centimeters, figure }                     from '../../../lib/shared/common/lengths.ts'
import * as gauges                                 from '../../../lib/shared/findings/gauges.ts'
import { type Bands, HOURLY_KNOWN, bandedHours }   from '../../../lib/shared/findings/hourly.ts'
import * as found                                  from '../../../lib/shared/findings/traces.ts'
import { inDrawing }                               from '../../shared/drawn.tsx'

export type Trace = found.Trace

type Layout = 'mid' | 'narrow' | 'wide'

/**
 * Portland's passes, oldest first, and the offset and spread of those the
 * screen keeps.
 */
export const ONE    = gauges.tracedOf(found.PORTLAND)
export const PASSES = ONE.passes
export const KEPT   = PASSES.filter(trace => !trace.screened)
export const OFFSET = found.offsetOf(PASSES)
export const SPREAD = found.spreadOf(found.keptOf(PASSES))
export const UPPER  = OFFSET + SPREAD.mad
export const LOWER  = OFFSET - SPREAD.mad

const DAY    = 864e5
const FIRST  = Date.parse(PASSES[0]!.time) - 25 * DAY
const LAST   = Date.parse(PASSES.at(-1)!.time) + 25 * DAY
const DATE         = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
export const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', year: 'numeric' })
export const YEARS = [...new Set(PASSES.map(trace => new Date(trace.time).getUTCFullYear()))]

/**
 * The reach of the tide's axis in centimeters, from the lowest to the
 * highest of NOAA's hourly levels and the heights at the passes, and of the
 * residuals' axis, in whole centimeters either side of the surface.
 */
export const [TIDE_LO, TIDE_HI] = extent([
  ...HOURLY_KNOWN,
  ...PASSES.map(trace => trace.height)
]) as [number, number]
export const GAP                = { high: 20, low: -6 } as const

/**
 * What each layout sets in pixels: the most passes the window opens, the
 * margin left of the plot, the tide's height, the gap from the tide to the
 * loupe, the loupe's height, and how wide its right gutter runs.
 */
const LAYOUTS: Readonly<Record<Layout, {
  readonly count: number
  readonly gap: number
  readonly left: number
  readonly lens: number
  readonly rug: number
  readonly tide: number
}>> = {
  mid    : { count: 14, gap: 88, left: 56, lens: 210, rug: 56, tide: 160 },
  narrow : { count: 8,  gap: 72, left: 48, lens: 190, rug: 36, tide: 130 },
  wide   : { count: 22, gap: 88, left: 56, lens: 230, rug: 84, tide: 180 }
}

export const timeOf = (trace: Trace): number => Date.parse(trace.time)
const layoutOf = (width: number): Layout => width < 520 ? 'narrow' : width < 920 ? 'mid' : 'wide'
const scaleOf = (lo: number, hi: number, top: number, bottom: number) => (value: number): number =>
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
export interface Frame {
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
  readonly opened    : readonly Trace[]
  readonly right     : number
  readonly rugR      : number
  readonly slot      : number
  readonly span      : readonly [first: number, last: number]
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
export function frameOf(width: number, start: number | null): Frame {
  const wide      = Math.max(width, 280)
  const layout    = layoutOf(wide)
  const { gap, left, lens, rug, tide: tideH } = LAYOUTS[layout]
  const count     = Math.min(LAYOUTS[layout].count, PASSES.length)
  const first     = svg.clamp(start ?? PASSES.length - count, 0, PASSES.length - count)
  const right     = wide - 4
  const lensT     = tideH + gap
  const lensB     = lensT + lens
  const lensRight = right - rug
  const slot      = (lensRight - left) / count
  const opened    = PASSES.slice(first, first + count)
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
    opened,
    right,
    rugR    : lensRight + rug - 4,
    slot,
    span    : [timeOf(opened[0]!), timeOf(opened.at(-1)!)],
    tall   : lensB + 30,
    tideH,
    tideY   : scaleOf(TIDE_LO, TIDE_HI, 28, tideH),
    wide,
    x       : time => svg.lerp(left, right, (time - FIRST) / (LAST - FIRST))
  }
}

const BANDS = new Map<string, Bands>()

/**
 * The lowest and the highest of NOAA's hourly levels across each pixel from
 * `left` to `right`, which the tide draws as a band.
 */
export function bandOf({ at, left, right }: Frame): Bands {
  const key = `${left} ${right}`
  const kept = BANDS.get(key)
  if (kept) return kept
  const band = bandedHours(at(left), at(right), Math.ceil(right - left) + 1)
  BANDS.set(key, band)
  return band
}

const meters = (value: number): string => `${figure(value / 100, { places: 2, signed: true })} m`

/**
 * Reads out the pass reached, or how to reach one.
 */
export function readout(trace: Trace | undefined): string {
  if (!trace) {
    return 'Drag along the tide, or move to it with the Tab key and step with the arrow keys, to open other passes; point at one below to read it.'
  }
  const day = DATE.format(timeOf(trace))
  return trace.screened
    ? `${day}: NOAA at ${meters(trace.level)}, a pass the screen sets aside`
    : `${day}: NOAA at ${meters(trace.level)}, SWOT ${centimeters(trace.residual, { signed: true })} from it`
}

const place = (event: PointerEvent) =>
  inDrawing((event.currentTarget as Element).querySelector('svg') ?? undefined, event)

function keyedPass(
  event   : KeyboardEvent,
  frame   : Frame,
  slider  : Slider,
  cursor  : Ref<number | null>,
  stepped : Ref<boolean>,
  thumb   : (event: KeyboardEvent) => void
): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const { count, first } = frame
  const jump = (delta: number): void => {
    event.preventDefault()
    stepped.value = true
    slider.setValue(svg.clamp((cursor.value ?? (delta < 0 ? first + count : first - 1)) + delta, 0, PASSES.length - 1))
    stepped.value = false
  }
  if (event.key === 'PageDown' || event.key === 'PageUp') { jump(event.key === 'PageDown' ? count : -count); return }
  if (cursor.value === null && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { jump(event.key === 'ArrowLeft' ? -1 : 1); return }
  stepped.value = true
  thumb(event)
  stepped.value = false
}

function hoveredPass(shown: Frame, event: PointerEvent): Trace | undefined {
  const [x, y] = place(event)
  const index  = Math.floor((x - shown.left) / shown.slot)
  return y > shown.lensT && y < shown.lensB && index >= 0 && index < shown.count ? PASSES[shown.first + index] : undefined
}

interface PortlandControls {
  events  : (shown: Frame) => Record<string, unknown>
  frame   : ComputedRef<Frame>
  reached : ComputedRef<Trace | undefined>
  slider  : Slider
}

/**
 * Binds kit `Slider` and loupe hover to Portland's tide window.
 */
export function usePortland(width: () => number): PortlandControls {
  const start   = ref<number | null>(null)
  const cursor  = ref<number | null>(null)
  const pointed = shallowRef<Trace>()
  const stepped = ref(false)
  const frame   = computed(() => frameOf(width(), start.value))
  const pass    = computed({
    get : () => cursor.value ?? frame.value.first + Math.floor(frame.value.count / 2),
    set : to => {
      const at               = Math.round(svg.clamp(to, 0, PASSES.length - 1))
      const { count, first } = frame.value
      cursor.value           = stepped.value ? at : null
      start.value            = stepped.value
        ? (at < first ? at : at >= first + count ? at - count + 1 : first)
        : svg.clamp(at - Math.floor(count / 2), 0, PASSES.length - count)
    }
  })
  const slider = new Slider(pass, {
    fromPointer : event => nearest(frame.value.at(place(event)[0])),
    label       : `The tide at ${ONE.name}; the arrow, Home, End, and page keys step through its passes`,
    largeStep   : () => frame.value.count,
    max         : PASSES.length - 1,
    min         : 0,
    pans        : true,
    step        : 1,
    valueText   : at => readout(PASSES[Math.round(at)])
  })
  const reached = computed(() => pointed.value ?? (cursor.value === null ? undefined : PASSES[cursor.value]))
  const events  = (shown: Frame): Record<string, unknown> => {
    const [thumb, track] = [slider.thumb, slider.track]
    const thumbBlur      = (thumb as Record<string, unknown>).onFocusout as ((event: FocusEvent) => void) | undefined
    return {
      ...thumb,
      ...track,
      onBlur         : (event: FocusEvent) => { thumbBlur?.(event); cursor.value = null },
      onKeydown      : (event: KeyboardEvent) => { keyedPass(event, shown, slider, cursor, stepped, thumb.onKeydown) },
      onPointerdown  : (event: PointerEvent) => { if (place(event)[1] <= shown.tideH + 20) { cursor.value = null; track.onPointerdown(event) } },
      onPointerleave : () => { pointed.value = undefined },
      onPointermove  : (event: PointerEvent) => {
        if (slider.dragging.value) track.onPointermove(event)
        else pointed.value = hoveredPass(shown, event)
      }
    }
  }
  return { events, frame, reached, slider }
}
