import { useDriven } from '@tidemark/kit/motion'
import { tv } from 'tailwind-variants/lite'
import { type VNode, computed, onMounted, shallowRef, watch } from 'vue'

import { ticking } from '../../../../lib/shared/drawing/frames.ts'
import { useColumn } from '../../../shared/drawn.tsx'
import type { Flow } from './flow.ts'
import { type Laid, Painter } from './painter.ts'
import { TOY, seconds, whole, windowAfter } from './pace.ts'

const MOTION = 'motion-safe:transition-colors motion-safe:duration-fade'

/**
 * The plate's parts: the raised frame and the drawing it holds, the fetch and
 * its door on the left, the lanes, and the host on the right, the names in
 * small capitals over them, the ladder of waits beneath as pills in two rows
 * on a phone, and the line on its foot.
 */
const PARTS = tv({
  slots: {
    band    : 'veil-seacaller-shown/14 stroke-none',
    block   : 'fill-sunken stroke-rule stroke-1',
    caption : 'caps text-quiet',
    frame   : 'tr @container relative my-22 overflow-hidden rounded-12 border border-rule bg-raised',
    gate    : 'fill-ube-shown',
    jaw     : 'fill-ink',
    ladder  : 'grid gap-10 border-t border-rule px-16 py-14',
    lit     : 'bg-ube-shown font-600 text-page',
    name    : 'fill-quiet caps',
    note    : 'm-0 border-t border-rule px-16 py-12 text-14/1.5 text-pretty text-quiet',
    now     : 'fill-ink font-numerals text-12.48 font-600 tracking-0.1 uppercase tabular-nums',
    packet  : 'pointer-events-none fill-seacaller-shown motion-safe:transition-colors motion-safe:duration-fade',
    plate   : 'block w-full select-none',
    rung    : `rounded-pill py-5 text-center caps whitespace-nowrap tabular-nums ${MOTION}`,
    rungs   : 'grid grid-cols-8 gap-6 @max-600:grid-cols-4',
    unlit   : 'bg-sunken text-quiet',
    wait    : 'fill-ube-shown font-numerals text-12.48 font-600 tracking-0.1 uppercase tabular-nums'
  }
})()

/**
 * The height of the head over the lanes and the margin at each side, in the
 * plate's pixels.
 */
const HEAD  = 42
const INSET = 12

/** Every window a run of refusals opens, from the first to the ceiling. */
const WINDOWS: readonly number[] = Array.from({ length: 8 }, (_, at) => windowAfter(at + 1))

const BLOCK = { narrow: 40, wide: 64 }
const PITCH = { narrow: 13, wide: 17 }
const FOOT  = 8

/** The layout `width` gives the plate, narrower blocks and lanes in a `narrow` column. */
const layOut = (width: number, narrow: boolean): Laid => {
  const block  = narrow ? BLOCK.narrow : BLOCK.wide
  const pitch  = narrow ? PITCH.narrow : PITCH.wide
  return { doorX: block + INSET, hostX: width - block - INSET, narrow, pitch, seatX: INSET - 4 + block / 2, width, y0: HEAD, y1: HEAD + pitch * TOY.opening }
}

/** What the plate draws from: the layout, the painted nodes, the toy, and the counts the text reads. */
interface Drawn {
  flow    : Flow
  laid    : Laid
  painter : Painter
  peak    : number
  places  : number
}

/**
 * The plate: the fetch with its door, the lanes, the host `host` draws over
 * them, the ladder of waits, and the line on its foot.
 */
const drawPlate = ({ flow, laid: l, painter, peak, places }: Drawn, host: (laid: Laid) => VNode, label: string): VNode => {
  const line = l.y0 - 10
  return (
    <>
      <svg aria-label={label} class={PARTS.plate()} height={l.y1 + FOOT + INSET - 4} width={l.width}>
        <rect class={PARTS.block()} height={l.y1 - l.y0} rx={6} width={l.doorX - 4 - INSET} x={INSET} y={l.y0} />
        <text class={PARTS.name()} text-anchor='middle' x={l.seatX} y={line}>fetch</text>
        <text class={PARTS.now()} x={l.doorX + 12} y={line}>{`${places} at once`}</text>
        <text class={PARTS.wait()} ref={painter.waiting} text-anchor={l.narrow ? 'end' : 'middle'} x={l.narrow ? l.hostX - 30 : (l.doorX + l.hostX) / 2} y={line} />
        <text class={PARTS.name()} text-anchor='end' x={l.width - INSET - 2} y={line}>host</text>
        <rect class={PARTS.band()} height={0} ref={painter.band} width={l.hostX - l.doorX} x={l.doorX} y={l.y0} />
        <rect class={PARTS.jaw()} height={0} ref={painter.jawTop} rx={1.5} width={8} x={l.doorX - 4} y={l.y0} />
        <rect class={PARTS.jaw()} height={0} ref={painter.jawBottom} rx={1.5} width={8} x={l.doorX - 4} y={l.y1} />
        <rect class={PARTS.gate()} height={0} ref={painter.bar} rx={1.5} width={8} x={l.doorX - 4} y={l.y0} />
        {host(l)}
        {flow.pool.map((_, at) => (
          <circle class={PARTS.packet()} ref={element => { if (element) painter.dots.value[at] = element as SVGCircleElement }} />
        ))}
      </svg>
      <div class={PARTS.ladder()}>
        <span class={PARTS.caption()}>Longest wait</span>
        <div class={PARTS.rungs()}>
          {WINDOWS.map((window, at) => (
            <span class={[PARTS.rung(), at < peak ? PARTS.lit() : PARTS.unlit()]}>{seconds(window).replace('.0', '')}</span>
          ))}
        </div>
      </div>
      <p class={PARTS.note()}>The rules are the fetch’s own, the sizes illustrative, not measured, since CO-OPS names no rate. Long waits run fast.</p>
    </>
  )
}

/**
 * Runs a `Flow` on the browser's clock while the plate is in view and paints
 * it through a `Painter`, repainting from scratch when the width changes.
 */
export function useGate(flow: Flow) {
  const { across, box: frame, narrow } = useColumn()
  const painter = new Painter(flow)
  const laid    = computed(() => layOut(across.value, narrow.value))
  const places  = shallowRef(whole(flow.pace.taking))
  const peak    = shallowRef(0)
  const clock   = ticking(delta => {
    flow.tick(delta)
    places.value = whole(flow.pace.taking)
    peak.value   = flow.peak
    painter.paint(laid.value, delta)
  })

  useDriven(() => clock, frame)

  onMounted(() => { painter.paint(laid.value) })
  watch(across, () => {
    painter.placed = false
    painter.paint(laid.value)
  }, { flush: 'post' })

  const plate = (host: (laid: Laid) => VNode, label: string): VNode => (
    <figure class={PARTS.frame()} ref={frame}>
      {drawPlate({ flow, laid: laid.value, painter, peak: peak.value, places: places.value }, host, label)}
    </figure>
  )

  return { frame, plate }
}
