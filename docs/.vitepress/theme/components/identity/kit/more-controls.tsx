import {
  Accordion,
  Collapsible,
  Combobox,
  Dialog,
  Grip,
  Slider,
  Tabs,
  ToggleGroup,
  leftAt
} from '@tidemark/kit/controls'
import * as svg from '@tidemark/kit/drawing'
import { useVModel } from '@vueuse/core'
import { type Ref, computed, defineComponent, ref } from 'vue'

import { PARTS } from './parts.tsx'

const KM = { max: 60, min: 5 } as const
const STEPS = [
  ['fetch', 'Fetch', 'Downloads the gauge records and SWOT passes.'],
  ['match', 'Match', 'Pairs each pass with the nearest gauge readings.'],
  ['compare', 'Compare', 'Computes the offset and spread across passes.']
] as const
const PLACES = ['Portland', 'Bar Harbor', 'Eastport', 'Cutler'] as const
const VIEWS = ['Summary', 'Passes', 'Notes'] as const
const BANDS = ['North', 'South', 'Screened'] as const

/**
 * A radius a reader drags, presses, or steps between 5 and 60 kilometers,
 * read out above its track.
 */
export const Radius = defineComponent({
  emits: ['update:km'],
  props: { km: { required: true, type: Number } },
  setup(props, { emit }) {
    const km = useVModel(props, 'km', emit) as Ref<number>
    const track = ref<HTMLElement>()
    const grip = new Grip(km, {
      fromPointer: event => {
        const { left, width } = track.value!.getBoundingClientRect()
        return Math.round(svg.lerp(KM.min, KM.max, svg.clamp((event.clientX - left) / width)))
      },
      ...KM,
      label: 'Radius',
      pans: true,
      step: 1,
      valueText: value => `${value} km`
    })
    return () => (
      <div class={PARTS.well()}>
        <div class={PARTS.head()}>
          <span class={PARTS.caps()}>Radius</span>
          <code class='tabular-nums'>{`${km.value} km`}</code>
        </div>
        <div {...grip.track} class='relative h-8 cursor-pointer rounded-4 bg-raised ring-1 ring-rule' ref={track}>
          <span
            {...grip.slider}
            class='absolute top-1/2 size-16 -translate-1/2 rounded-8 border-2 border-page bg-link shadow-lift'
            style={{ left: leftAt((km.value - KM.min) / (KM.max - KM.min)) }}
          />
        </div>
      </div>
    )
  }
})

/**
 * A linear radius slider backed by kit `Slider`.
 */
export const LinearRadius = defineComponent({
  emits: ['update:km'],
  props: { km: { required: true, type: Number } },
  setup(props, { emit }) {
    const km = useVModel(props, 'km', emit) as Ref<number>
    const slider = new Slider(km, {
      ...KM,
      label: 'Linear reach',
      pans: true,
      step: 1,
      valueText: value => `${Math.round(value)} km`
    })
    return () => (
      <div {...slider.root} class={PARTS.well()}>
        <div class={PARTS.head()}>
          <span class={PARTS.caps()}>Reach</span>
          <code class='tabular-nums'>{`${Math.round(km.value)} km`}</code>
        </div>
        <div {...slider.track} class='relative h-8 cursor-pointer rounded-4 bg-raised ring-1 ring-rule'>
          <span
            {...slider.thumb}
            class='absolute top-1/2 size-16 -translate-1/2 rounded-8 border-2 border-page bg-link shadow-lift'
            style={{ left: leftAt((km.value - KM.min) / (KM.max - KM.min)) }}
          />
        </div>
      </div>
    )
  }
})

/**
 * Three collapsible steps backed by kit `Accordion`.
 */
export const ThreeSteps = defineComponent({
  setup() {
    const open = ref<readonly string[]>(['fetch'])
    const accordion = new Accordion(open)
    return () => (
      <div {...accordion.root} class='grid gap-4'>
        {STEPS.map(([key, title, body]) => (
          <div {...accordion.item(key)} class='rounded-6 border border-rule bg-raised' key={key}>
            <button
              {...accordion.trigger(key)}
              class='flex w-full cursor-pointer items-center justify-between px-10 py-6 text-left caps text-ink focus-visible:focus-ring'
            >
              <span>{title}</span>
              <span aria-hidden='true'>{accordion.opens(key) ? '−' : '+'}</span>
            </button>
            <div {...accordion.content(key)} class='border-t border-rule px-10 py-6 text-14 text-quiet'>
              {body}
            </div>
          </div>
        ))}
      </div>
    )
  }
})

/**
 * One disclosure toggle backed by kit `Collapsible`.
 */
export const KeyFold = defineComponent({
  setup() {
    const open = ref(false)
    const fold = new Collapsible(open)
    return () => (
      <div {...fold.root} class={PARTS.well()}>
        <button
          {...fold.trigger}
          class='w-max cursor-pointer rounded-6 border border-rule bg-raised px-10 py-4 caps text-ink focus-visible:focus-ring'
        >
          {fold.open ? 'Hide note' : 'Show note'}
        </button>
        <div {...fold.content()} class='rounded-6 bg-sunken px-10 py-6 text-14 text-quiet'>
          Each pass compares SWOT against the nearest tide gauge.
        </div>
      </div>
    )
  }
})

/**
 * A filterable gauge picker backed by kit `Combobox`.
 */
export const FilterGauges = defineComponent({
  setup() {
    const query = ref('')
    const picked = ref<readonly string[]>(['Portland'])
    const found = computed(() => PLACES.filter(place => place.toLowerCase().includes(query.value.toLowerCase())))
    const box = new Combobox(found, {
      inputValue: query,
      itemLabel: place => place,
      itemValue: place => place,
      multiple: true,
      onSelect: value => {
        picked.value = picked.value.includes(value)
          ? picked.value.filter(each => each !== value)
          : [...picked.value, value]
      },
      open: true,
      placeholder: 'Find a gauge',
      value: picked
    })
    return () => (
      <div {...box.root} class={PARTS.well()}>
        <input
          {...box.input}
          aria-label='Find a gauge'
          class='rounded-6 border border-rule bg-page px-8 py-4 text-14 text-ink focus-visible:focus-ring'
        />
        <div {...box.list} aria-label='Gauges' class='flex flex-wrap gap-6'>
          {found.value.map(place => (
            <button
              {...box.item(place)}
              class='cursor-pointer rounded-pill border border-rule px-10 py-2 caps text-quiet aria-selected:bg-tint aria-selected:text-link'
              key={place}
              type='button'
            >
              {place}
            </button>
          ))}
        </div>
      </div>
    )
  }
})

/**
 * A modal dialog surface backed by kit `Dialog`.
 */
export const ModalSheet = defineComponent({
  setup() {
    const open = ref(false)
    const dialog = new Dialog(open, { ariaLabel: 'Example modal' })
    return () => (
      <div class={PARTS.well()}>
        <button
          {...dialog.trigger}
          class='w-max cursor-pointer rounded-6 border border-rule bg-raised px-10 py-4 caps text-ink focus-visible:focus-ring'
        >
          {dialog.open ? 'Close dialog' : 'Open dialog'}
        </button>
        {dialog.open ? (
          <div {...dialog.content()} class='rounded-8 border border-rule bg-raised p-10 shadow-lift'>
            <p {...dialog.title} class={PARTS.said()}>
              Dialog open
            </p>
            <button {...dialog.close} class='mt-6 cursor-pointer rounded-6 border border-rule px-8 py-2 caps text-link'>
              Close
            </button>
          </div>
        ) : null}
      </div>
    )
  }
})

/**
 * Three views switched via kit `Tabs`.
 */
export const ThreeViews = defineComponent({
  setup() {
    const active = ref<string | null>(VIEWS[0])
    const tabs = new Tabs(active, { label: 'Views' })
    return () => (
      <div {...tabs.root} class={PARTS.well()}>
        <div {...tabs.list} class='flex gap-8 border-b border-rule pb-4'>
          {VIEWS.map(view => (
            <button
              {...tabs.trigger(view)}
              class='cursor-pointer border-b-2 border-transparent pb-2 caps text-quiet aria-selected:border-link aria-selected:text-ink'
              key={view}
            >
              {view}
            </button>
          ))}
        </div>
        {VIEWS.map(view => (
          <p {...tabs.panel(view)} class={PARTS.said()} key={view}>{`${view} panel`}</p>
        ))}
      </div>
    )
  }
})

/**
 * Multi-select toggle chips backed by kit `ToggleGroup`.
 */
export const KeepOrDrop = defineComponent({
  setup() {
    const kept = ref<readonly string[]>(['North', 'South'])
    const toggles = new ToggleGroup(kept, { multiple: true })
    return () => (
      <div {...toggles.root} aria-label='Bands kept' class='flex flex-wrap gap-6'>
        {BANDS.map(band => (
          <button
            {...toggles.item(band)}
            class='cursor-pointer rounded-pill border border-rule px-10 py-3 caps text-quiet aria-pressed:bg-tint aria-pressed:text-link'
            key={band}
          >
            {band}
          </button>
        ))}
      </div>
    )
  }
})
