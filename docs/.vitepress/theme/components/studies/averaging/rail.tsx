import { Slider, leftAt } from '@tidemark/kit/controls'
import { clamp } from '@tidemark/kit/drawing'
import { useElementSize, useVModel } from '@vueuse/core'
import { type CSSProperties, type Ref, type VNode, computed, defineComponent, ref, watch } from 'vue'

import { MARKED, MOST } from './model.ts'

const DOUBLINGS = Math.log2(MOST)

/**
 * The count a place along the rail stands for, each doubling an equal step.
 */
const countAt = (place: number): number => Math.max(1, Math.round(2 ** place))

/**
 * The count's chip in the look of the kit's Menu chip, the raised ground with
 * a 14 percent wash of the hue inside a ring of it, its half width wide enough
 * for the widest count.
 */
const CHIP = {
  half: 52,
  shape: 'w-104 gap-7 rounded-8 raised-toronto-shown/14 inset-ring-1 inset-ring-toronto-shown px-9'
} as const

/**
 * The curve and the time every moving part of the rail settles on.
 */
const GLIDE = 'ease-glide motion-safe:duration-settle'

/**
 * The ticks at each doubling beneath the groove, those up to `count` lit.
 */
const ticksOf = (count: number): VNode[] =>
  MARKED.map(one => {
    const past = one <= count
    return (
      <span
        class='absolute top-58 grid -translate-x-1/2 justify-items-center gap-4'
        style={{ left: leftAt(Math.log2(one) / DOUBLINGS) }}
      >
        <span
          class={[
            'h-6 w-2 rounded-1 duration-settle motion-safe:transition-colors',
            past ? 'bg-toronto-shown' : 'bg-rule'
          ]}
        />
        <span
          class={[
            'font-numerals text-11 tabular-nums duration-settle motion-safe:transition-colors',
            past ? 'text-ink' : 'text-quiet'
          ]}
        >
          {one}
        </span>
      </span>
    )
  })

/**
 * The raised thumb with its grip ridges at `share` along the groove, lifting
 * while held, where a drag sets it straight from the pointer so only the lift
 * eases.
 */
const thumbOf = (slider: Slider, share: number): VNode => (
  <span
    {...slider.thumb}
    class={[
      'group/thumb absolute top-36 grid h-28 w-20 -translate-x-1/2 cursor-grab grid-flow-col place-content-center gap-3 rounded-6 bg-raised shadow-knob outline-none',
      'hover:shadow-knobbed focus-visible:focus-ring active:cursor-grabbing motion-safe:transition-[left,box-shadow,scale]',
      GLIDE,
      slider.dragging.value ? 'scale-110 shadow-knobbed' : ''
    ]}
    style={{ left: leftAt(share), ...(slider.dragging.value ? { transitionProperty: 'box-shadow, scale' } : {}) }}
  >
    {[0, 1, 2].map(() => (
      <span class='h-12 w-1 rounded-1 bg-rule group-hover/thumb:bg-quiet' />
    ))}
  </span>
)

/**
 * The chip above the thumb at `left` pixels along the groove, holding `count`,
 * still while a drag sets it straight from the pointer.
 */
const chipOf = (count: number, left: number, still: CSSProperties): VNode => (
  <span
    class={[
      'absolute top-2 flex h-26 -translate-x-1/2 items-center justify-center',
      CHIP.shape,
      GLIDE,
      'motion-safe:transition-[left]'
    ]}
    style={{ left: `${left}px`, ...still }}
  >
    <span class='caps text-deep'>{count === 1 ? 'Pass' : 'Passes'}</span>
    <span class='w-18 text-right font-numerals text-15 tabular-nums text-ink'>{count}</span>
  </span>
)

/**
 * Builds the rail's slider control and settles its place onto the rounded
 * count once a drag ends or a sweep lands.
 */
const railSlider = (place: Ref<number>, count: Ref<number>): Slider => {
  const held = computed({
    get: () => place.value,
    set: value => {
      place.value = value
      count.value = countAt(value)
    }
  })
  const slider = new Slider(held, {
    label: 'Passes averaged',
    max: DOUBLINGS,
    min: 0,
    pans: true,
    step: 0.25,
    valueText: () => `${count.value} ${count.value === 1 ? 'pass' : 'passes'}`
  })
  // Once the pointer lifts, the thumb settles onto its count's own place.
  watch(slider.dragging, now => {
    if (!now) place.value = Math.log2(count.value)
  })
  watch(slider.sweeping, now => {
    if (now && !slider.dragging.value) place.value = Math.log2(count.value)
  })
  return slider
}

/**
 * A slider made to read as a physical control: a sunk groove with its filled
 * run, a raised thumb with grip ridges that lifts while held, the count it
 * holds on a chip above it, and ticks at each doubling beneath. A drag
 * moves the thumb with the pointer, and on release, a press, or a key, the
 * thumb eases to the exact place of the count it holds.
 */
export const Rail = defineComponent({
  emits: ['update:count'],
  name: 'PassesRail',
  props: { count: { required: true, type: Number } },

  setup(props, { emit }) {
    const count = useVModel(props, 'count', emit) as Ref<number>
    const place = ref(Math.log2(count.value))
    const track = ref<HTMLElement>()
    const { width } = useElementSize(track)
    const slider = railSlider(place, count)

    return (): VNode => {
      const share = place.value / DOUBLINGS
      const still = slider.dragging.value ? { transitionProperty: 'none' } : {}
      const span = width.value || 600
      const chip = clamp(share * span, CHIP.half, Math.max(CHIP.half, span - CHIP.half))
      return (
        <div {...slider.root} class='grid gap-2 pt-4'>
          <span class='caps flex min-h-26 items-center text-quiet'>Passes averaged</span>
          <div {...slider.track} class='relative mx-14 h-92 cursor-ew-resize' ref={track}>
            {chipOf(count.value, chip, still)}
            <span class='absolute inset-x-0 top-46 h-8 rounded-pill bg-sunken shadow-groove' />
            <span
              class={[
                'absolute top-46 left-0 h-8 rounded-pill bg-toronto-shown',
                GLIDE,
                'motion-safe:transition-[width]'
              ]}
              style={{ width: leftAt(share), ...still }}
            />
            {ticksOf(count.value)}
            {thumbOf(slider, share)}
          </div>
        </div>
      )
    }
  }
})
