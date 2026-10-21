import { refDebounced } from '@vueuse/core'
import { type Ref, type VNode, computed, defineComponent, h, mergeProps, reactive, ref, toRef } from 'vue'

import * as pass                 from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }               from '../../../lib/shared/heights/schemas.ts'
import { Choice }                from '../../controls/choice.ts'
import { Grip, leftAt }          from '../../controls/grip.ts'
import { Switch }                from '../../controls/switch.ts'
import { pixelGrid }             from './grid.ts'
import { heightAgainstDistance } from './scatter.ts'

/**
 * One setting a reader drags, as its name, its bounds, its step, and the way
 * its value reads beside it.
 */
interface Dragged {
  label : string
  max   : number
  min   : number
  step  : number
  shown : (value: number) => string
}

/**
 * The milliseconds the widget waits after a setting stops moving before it
 * reduces the pass again, since the bootstrap draws a thousand resamples.
 */
const SETTLE = 120

/**
 * The reductions a reader picks between, in the order the choice lays them out.
 */
const REDUCTIONS: readonly pass.Reduction[] = ['median', 'clipped']

/**
 * A length in meters as the readout writes it, in centimeters to two places.
 */
const centimeters = (meters: number | null): string => meters === null ? 'none' : `${(meters * 100).toFixed(2)} cm`

/**
 * A surface type as a reader reads it, as in `Open ocean`.
 */
const spoken = (surface: string): string => surface.replaceAll('_', ' ').replace(/^./u, first => first.toUpperCase())

/**
 * A setting a reader drags along its track or steps with the keys, named
 * beside the value it holds.
 */
const Slider = defineComponent({
  emits : ['update:value'],
  name  : 'HeightsSlider',
  props : {
    dragged : { required: true, type: Object as () => Dragged },
    value   : { required: true, type: Number }
  },

  setup(props, { emit }) {
    const track = ref<HTMLElement>()
    const held  = computed({
      get : () => props.value,
      set : value => { emit('update:value', Math.round(value / props.dragged.step) * props.dragged.step) }
    })
    const grip = new Grip(held, {
      fromPointer : event => {
        const box = track.value!.getBoundingClientRect()
        return props.dragged.min + (event.clientX - box.left) / (box.width || 1) * (props.dragged.max - props.dragged.min)
      },
      label     : props.dragged.label,
      max       : props.dragged.max,
      min       : props.dragged.min,
      pans      : true,
      step      : props.dragged.step,
      valueText : props.dragged.shown
    })
    return () => {
      const share = (props.value - props.dragged.min) / (props.dragged.max - props.dragged.min)
      return h('div', { class: 'tm-heights-setting' }, [
        h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-heights-name' }, props.dragged.label),
        h('span', { 'aria-hidden': 'true', 'class': 'tm-heights-value' }, props.dragged.shown(props.value)),
        h('div', mergeProps(grip.track, { class: 'tm-heights-track', ref: track }), [
          h('span', { class: 'tm-heights-fill', style: { width: leftAt(share) } }),
          h('span', mergeProps(grip.slider, { class: 'tm-heights-knob', style: { left: leftAt(share) } }))
        ])
      ])
    }
  }
})

/**
 * The line beneath the drawings naming the height, the samples it rests on, its
 * spread, and every uncertainty, or why the pass gives no height.
 */
function readout(selected: pass.Selected, reduced: pass.Reduced | null, settings: pass.Settings): VNode {
  const radius = `${(settings.radius / 1000).toFixed(2)} km`
  if (!reduced) {
    return h('p', { 'aria-live': 'polite', 'class': 'tm-heights-readout' }, [
      `No height, since ${selected.usable.length} of the ${selected.within.length} samples within ${radius} `
      + `meet every condition, fewer than the ${settings.fewest} a pass needs.`
    ])
  }
  return h('dl', { 'aria-live': 'polite', 'class': 'tm-heights-readout' }, [
    ['Height', `${reduced.height.toFixed(3)} m`],
    ['Kept', `${reduced.count} of ${selected.usable.length} usable, ${selected.within.length} within ${radius}`],
    ['Spread', centimeters(reduced.spread)],
    ['Bootstrap', centimeters(reduced.bootstrap)],
    ['Analytic', centimeters(reduced.analytic)],
    ['SWOT', centimeters(reduced.swot)]
  ].map(([term, value]) => h('div', {}, [h('dt', { class: 'tm-caps' }, term), h('dd', {}, value)])))
}

/**
 * The reduction a reader picks, as a radio group of two.
 */
function reductionChoice(chosen: Ref<pass.Reduction>, choice: Choice<pass.Reduction>): VNode {
  return h('div', { 'aria-label': 'Reduction', 'class': 'tm-heights-choice', ...choice.group }, REDUCTIONS.map(reduction =>
    h('button', { class: 'tm-heights-option', type: 'button', ...choice.option(reduction) }, spoken(reduction))))
}

/**
 * The widget on the heights page, one Level 2 pass at its gauge reduced to one
 * height under the settings a reader moves, drawn as the pixel grid map around
 * the gauge above the height against distance, with the height and every
 * uncertainty read out beneath. The settings open on the default each takes in
 * `tidemark run`, and the pass is reduced again a beat after a setting stops
 * moving.
 */
export const PassHeights = defineComponent({
  name: 'PassHeights',

  setup() {
    const settings = reactive<pass.Settings>({ ...pass.DEFAULTS, surfaces: [...pass.DEFAULTS.surfaces] })
    const chosen   = toRef(settings, 'reduction')
    const choice   = new Choice(chosen, REDUCTIONS)
    const settled  = refDebounced(computed(() => ({ ...settings, surfaces: [...settings.surfaces] })), SETTLE)
    const selected = computed(() => pass.selected(settled.value))
    const reduced  = computed(() => selected.value.usable.length >= settled.value.fewest
      ? pass.reduced(selected.value.usable, settled.value.reduction, pass.RESAMPLES)
      : null)
    const { coast, fewest, radius } = HEIGHTS.settings
    const sliders: [keyof pass.Settings & ('coast' | 'fewest' | 'radius'), Dragged][] = [
      ['radius', { label: 'Radius', max: pass.PASS.radius, min: radius.min, shown: value => `${(value / 1000).toFixed(2)} km`, step: radius.step }],
      ['coast', { label: 'Coast distance', max: coast.max, min: 0, shown: value => `${value} m`, step: coast.step }],
      ['fewest', { label: 'Fewest samples', max: fewest.max, min: 1, shown: String, step: fewest.step }]
    ]
    const flip = (surface: string, on: boolean): void => {
      settings.surfaces = on ? [...settings.surfaces, surface].toSorted() : settings.surfaces.filter(kept => kept !== surface)
    }
    return () => h('div', { class: 'tm-heights' }, [
      h('div', { 'aria-label': 'The selection\'s settings', 'class': 'tm-heights-settings', 'role': 'group' }, [
        reductionChoice(chosen, choice),
        ...sliders.map(([name, dragged]) => h(Slider, {
          'dragged'        : dragged,
          'onUpdate:value' : (value: number) => { settings[name] = value },
          'value'          : settings[name]
        })),
        h('div', { 'aria-label': 'Surfaces', 'class': 'tm-heights-surfaces', 'role': 'group' }, pass.SURFACES.map(surface =>
          h(Switch, {
            'on'          : settings.surfaces.includes(surface),
            'onUpdate:on' : (on: boolean) => { flip(surface, on) }
          }, () => spoken(surface))))
      ]),
      h('div', { class: 'tm-heights-plate' }, [pixelGrid(selected.value, reduced.value, settled.value.radius)]),
      reduced.value
        ? h('div', { class: 'tm-heights-plate' }, [
          heightAgainstDistance(selected.value.usable, reduced.value, settled.value.radius, settled.value.reduction === 'clipped')
        ])
        : null,
      readout(selected.value, reduced.value, settled.value)
    ])
  }
})
