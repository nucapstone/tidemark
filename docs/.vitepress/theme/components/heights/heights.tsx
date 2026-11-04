import { Choice, Grip, Switch, leftAt }                                          from '@tidemark/kit/controls'
import { lerp }                                                                  from '@tidemark/kit/drawing'
import { refDebounced }                                                          from '@vueuse/core'
import { type Ref, type VNode, computed, defineComponent, reactive, ref, toRef } from 'vue'

import * as pass                 from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }               from '../../../lib/shared/heights/schemas.ts'
import { pixelGrid }             from './grid.tsx'
import { PARTS }                 from './parts.ts'
import { heightAgainstDistance } from './scatter.tsx'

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
        return lerp(props.dragged.min, props.dragged.max, (event.clientX - box.left) / (box.width || 1))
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
      return (
        <div class={PARTS.setting()}>
          <span aria-hidden='true' class={PARTS.name()}>{props.dragged.label}</span>
          <span aria-hidden='true' class={PARTS.value()}>{props.dragged.shown(props.value)}</span>
          <div {...grip.track} class={PARTS.track()} ref={track}>
            <span class={PARTS.fill()} style={{ width: leftAt(share) }} />
            <span {...grip.slider} class={PARTS.knob()} style={{ left: leftAt(share) }} />
          </div>
        </div>
      )
    }
  }
})

/**
 * The line beneath the drawings naming the height and the samples it rests on,
 * or why the pass gives no height.
 */
function readout(selected: pass.Selected, reduced: pass.Reduced | null, settings: pass.Settings): VNode {
  const radius = `${(settings.radius / 1000).toFixed(2)} km`
  if (!reduced) {
    return (
      <p aria-live='polite' class={[PARTS.readout(), 'my-16']}>
        {`No height, since ${selected.usable.length} of the ${selected.within.length} samples within ${radius} `
      + `meet every condition, fewer than the ${settings.fewest} a pass needs.`}
      </p>
    )
  }
  return (
    <dl aria-live='polite' class={[PARTS.readout(), 'm-0']}>
      {[
    ['Height', `${reduced.height.toFixed(3)} m`],
    ['Kept', `${reduced.count} of ${selected.usable.length} usable, ${selected.within.length} within ${radius}`]
  ].map(([term, value]) => <div><dt class={PARTS.term()}>{term}</dt><dd class={PARTS.worth()}>{value}</dd></div>)}
    </dl>
  )
}

/**
 * The reduction a reader picks, as a radio group of two.
 */
function reductionChoice(chosen: Ref<pass.Reduction>, choice: Choice<pass.Reduction>): VNode {
  return (
    <div aria-label='Reduction' class={PARTS.choice()} {...choice.group}>
      {REDUCTIONS.map(reduction =>
    <label class={PARTS.option()} {...choice.option(reduction)}>
            {choice.radio(reduction)}
            {spoken(reduction)}
          </label>)}
    </div>
  )
}

/**
 * The widget on the heights page, one Level 2 pass at its gauge reduced to one
 * height under the settings a reader moves, drawn as the pixel grid map around
 * the gauge above the height against distance and its uncertainties, with the
 * height and the samples it rests on read out beneath. The settings open on the default each takes in
 * `tidemark run`, and a beat after a setting stops moving the widget reads
 * the reduction under the new settings, which `pass.reductionOf` makes once
 * for each.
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
      ? pass.reductionOf(settled.value)
      : null)
    const { coast, fewest, radius } = HEIGHTS.settings
    const sliders: [keyof pass.Settings & ('coast' | 'fewest' | 'radius'), Dragged][] = [
      ['radius', { label: 'Radius', max: pass.PASS.radius, min: radius.min, shown: value => `${(value / 1000).toFixed(2)} km`, step: radius.step }],
      ['coast', { label: 'Coast distance', max: coast.max, min: 0, shown: value => `${value} m`, step: coast.step }],
      ['fewest', { label: 'Fewest samples', max: fewest.max, min: fewest.min, shown: String, step: fewest.step }]
    ]
    const flip = (surface: string, on: boolean): void => {
      settings.surfaces = on ? [...settings.surfaces, surface].toSorted() : settings.surfaces.filter(kept => kept !== surface)
    }
    return () => (
      <div class={PARTS.base()}>
        <div aria-label="The selection's settings" class={PARTS.settings()} role='group'>
          {reductionChoice(chosen, choice)}
          {sliders.map(([name, dragged]) => <Slider
                                             dragged={dragged}
                                             onUpdate:value={(value: number) => { settings[name] = value }}
                                             value={settings[name]}
                                           />)}
          <div aria-label='Surfaces' class={PARTS.surfaces()} role='group'>
            {pass.SURFACES.map(surface =>
          <Switch
                        on={settings.surfaces.includes(surface)}
                        onUpdate:on={(on: boolean) => { flip(surface, on) }}
                      >
                        {{ default: () => spoken(surface) }}
                      </Switch>)}
          </div>
        </div>
        <div class={PARTS.plate()}>{pixelGrid(selected.value, reduced.value, settled.value.radius)}</div>
        {reduced.value
        ? <div class={PARTS.plate()}>
                    {heightAgainstDistance(selected.value.usable, reduced.value, settled.value.radius, settled.value.reduction === 'clipped')}
                  </div>
        : null}
        {readout(selected.value, reduced.value, settled.value)}
      </div>
    )
  }
})
