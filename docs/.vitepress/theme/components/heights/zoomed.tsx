import * as svg                              from '@tidemark/kit/drawing'
import { useResizeObserver, useTimeoutFn } from '@vueuse/core'
import { type ComputedRef, type PropType, type Ref, type VNode, computed, defineComponent, nextTick, ref, watch } from 'vue'

import { CoastMap, MARGIN, PINNED, RINGED }        from './coast.tsx'
import { PassDrawing }                             from './drawing.tsx'
import { framed }                                  from './frame.ts'
import { ZOOMED }                                  from './parts.ts'
import { COAST, inset, placeOf }                   from './places.ts'
import type { Reading }                            from './reading.ts'
import { type Zoom, offDrawing, useCarry, useZoom } from './zoom.ts'

/**
 * The back arrow in the drawing's corner.
 */
function backArrow(arrow: Ref<HTMLButtonElement | undefined>, back: () => void): VNode {
  return (
    <button aria-label='Back to the map' class={ZOOMED.back()} data-zoom='reading' onClick={(event: MouseEvent) => { event.stopPropagation(); back() }} ref={arrow} type='button'>
      <svg aria-hidden='true' class={ZOOMED.arrow()} viewBox='0 0 14 14'><path d='M12 7H2M6.5 2.5 2 7l4.5 4.5' /></svg>
      Map
    </button>
  )
}

/**
 * The carrier over the frame `width` by `height`, holding the held gauge's
 * ring and pin as they travel between the map and the drawing.
 */
const carrier = (width: number, height: number): VNode => (
  <svg aria-hidden='true' class={ZOOMED.carrier()} data-carry='carrier' viewBox={`0 0 ${width} ${height}`}>
    <circle class={ZOOMED.ringed()} data-carry='ring' r={RINGED} />
    <circle class={ZOOMED.pin()} data-carry='dot' r={PINNED} />
  </svg>
)

/**
 * Moves the focus onto the back arrow `arrow` as the frame `box` zooms in,
 * and again a beat later should a Menu closing have handed it to its chip.
 */
function useLanding(zoom: Zoom, box: Ref<HTMLElement | undefined>, arrow: Ref<HTMLButtonElement | undefined>): void {
  const settle = useTimeoutFn(() => {
    if (zoom.open.value && !box.value?.contains(document.activeElement)) arrow.value?.focus({ preventScroll: true })
  }, svg.DURATIONS.enter, { immediate: false })
  watch(zoom.open, open => {
    if (!open) return
    void nextTick(() => { arrow.value?.focus({ preventScroll: true }); settle.start() })
  })
}

/**
 * The frame's width as the sizer `sizer` measures it beside the height the
 * drawing of `reading` stands at that width, each width the observer reports
 * taken up on the next frame, so the page's height changes after the
 * observer's pass rather than inside it.
 */
function useSized(sizer: Ref<HTMLElement | undefined>, reading: Reading): ComputedRef<readonly [number, number]> {
  const width = ref(624)
  useResizeObserver(sizer, ([entry]) => requestAnimationFrame(() => { width.value = entry!.contentRect.width }))
  return computed(() => {
    const wide = Math.max(1, Math.round(width.value))
    const laid = framed(wide, 1, reading.reach.value)
    return [wide, Math.round(laid.height * Math.min(1, wide / laid.width))] as const
  })
}

/**
 * The frame under the strip, holding the coast's map with the gauges as pins
 * and the drawing of the gauge picked in the one place, as tall as the
 * drawing stands at the frame's width, which a sizer of no height measures,
 * so a change in the drawing's height never resizes what is measured. A
 * press near a pin, or a gauge picked in the strip's Menu, reads that
 * gauge's pass and grows its drawing out of the pin to fill the frame as the
 * map scales up behind it and fades, and the back arrow, a press outside the
 * drawing, or Escape zooms back out onto the map, the focus landing on the
 * gauge's pin, the carrier over both holding the held gauge's ring and pin
 * as they travel between the map and the drawing. Zoomed in, the focus rests
 * on the back arrow in the drawing's corner, taken back a beat later from a
 * Menu that hands it to its chip as it closes.
 */
export const ZoomFrame = defineComponent({
  name  : 'PassZoomFrame',
  props : {
    reading: { required: true, type: Object as PropType<Reading> }
  },

  setup(props) {
    const zoom  = useZoom()
    const box   = ref<HTMLElement>()
    const sizer = ref<HTMLElement>()
    const shown = ref<HTMLElement>()
    const arrow = ref<HTMLButtonElement>()
    const sized = useSized(sizer, props.reading)
    const map   = computed(() => inset(...sized.value, MARGIN))
    const held  = computed(() => placeOf(props.reading.station.value))
    const back   = (): void => { zoom.open.value = false }
    const press  = (event: MouseEvent): void => { if (zoom.open.value && offDrawing(box.value!, props.reading, event)) back() }
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !zoom.open.value) return
      event.preventDefault()
      back()
    }
    useLanding(zoom, box, arrow)
    useCarry(zoom.open, box, shown, () => map.value.at[held.value]!)
    return () => {
      const [wide, tall] = sized.value
      return (
        <div class={ZOOMED.frame()} onClick={press} onKeydown={escape} ref={box}>
          <div aria-hidden='true' class={ZOOMED.sizer()} ref={sizer} />
          <CoastMap
            height={tall}
            held={held.value}
            map={map.value}
            onOpen={(place: number) => { void zoom.go(props.reading, COAST[place]!.key) }}
            open={zoom.open.value}
            width={wide}
          />
          <div
            aria-label={`The pass at ${COAST[held.value]!.title}`}
            class={ZOOMED.shown()}
            data-open={zoom.open.value ? '' : undefined}
            inert={!zoom.open.value}
            ref={shown}
            role='group'
          >
            {backArrow(arrow, back)}
            <PassDrawing reading={props.reading} width={wide} />
          </div>
          {carrier(wide, tall)}
        </div>
      )
    }
  }
})
