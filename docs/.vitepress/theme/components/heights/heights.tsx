import { Choice, Grip, Menu, Switch, leftAt }                                            from '@tidemark/kit/controls'
import { lerp }                                                                         from '@tidemark/kit/drawing'
import { type PropType, type Ref, type VNode, computed, defineComponent, ref, toRef } from 'vue'

import * as pass                    from '../../../lib/shared/heights/pass.ts'
import { HEIGHTS }                  from '../../../lib/shared/heights/schemas.ts'
import { HUED, PARTS, SURFACE }     from './parts.ts'
import { GROUPS, nameOf }           from './places.ts'
import { type Reading, useReading } from './reading.ts'
import { ZoomFrame }                from './zoomed.tsx'
import { provideZoom, useZoom }     from './zoom.ts'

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
 * The reductions a reader picks between, in the order the choice lays them out.
 */
const REDUCTIONS: readonly pass.Reduction[] = ['median', 'clipped']

/**
 * A reduction as a reader reads it, as in `Median`.
 */
const spoken = (reduction: string): string => reduction.replace(/^./u, first => first.toUpperCase())

/**
 * A setting a reader drags along its track or steps with the keys, named
 * beside the value it holds, its knob and fill gliding to a press or a key
 * and following a drag at once.
 */
const Slider = defineComponent({
  emits : ['update:value'],
  name  : 'PassSlider',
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
      const sweep = grip.sweeping.value ? '' : undefined
      return (
        <div class={[PARTS.setting(), PARTS.span()]}>
          <span aria-hidden='true' class={PARTS.name()}>{props.dragged.label}</span>
          <span aria-hidden='true' class={PARTS.value()}>{props.dragged.shown(props.value)}</span>
          <div {...grip.track} class={PARTS.track()} ref={track}>
            <span class={PARTS.slid()} data-sweep={sweep} style={{ width: leftAt(share) }} />
            <span {...grip.slider} class={PARTS.knob()} data-sweep={sweep} style={{ left: leftAt(share) }} />
          </div>
        </div>
      )
    }
  }
})

/**
 * The reduction a reader picks, as a radio group of two over one lifted face
 * that slides under the tile picked, each tile dressed in `tile`.
 */
function reductionChoice(chosen: Ref<pass.Reduction>, choice: Choice<pass.Reduction>, tile: string): VNode {
  const at = REDUCTIONS.indexOf(chosen.value)
  return (
    <div aria-label='Reduction' class={[PARTS.groove(), PARTS.choice()]} {...choice.group}>
      <span aria-hidden='true' class={PARTS.under()}>
        <span class={PARTS.lifted()} style={{ translate: at ? 'calc(100% + 3px) 0' : '0 0' }} />
      </span>
      {REDUCTIONS.map(reduction =>
    <label class={tile} {...choice.option(reduction)}>
            {choice.radio(reduction)}
            {spoken(reduction)}
          </label>)}
    </div>
  )
}

/**
 * The classes the strip dresses the gauge's chip in: one line, its name
 * beside the count of tracks rather than above it, the name cut short rather
 * than wrapping.
 */
const CHIP = { chip: PARTS.chip(), detail: 'truncate', name: PARTS.named(), title: PARTS.picked() }

/**
 * The pass the gauge picked reads, as its number, cycle, and day, or that it
 * is loading or could not be read, said aloud as it changes, on one line.
 */
function passLine(reading: Reading): VNode {
  const { failed, gauged, loading, station } = reading
  const { cycle, day, number } = gauged.value.pass
  const named = nameOf(station.value)
  return (
    <span aria-live='polite' class={PARTS.passed()}>
      {failed.value
        ? `Could not read ${named}`
        : loading.value ? `Reading ${named}` : <>{`Pass ${number} · Cycle ${cycle} · `}<span class='whitespace-nowrap'>{day}</span></>}
    </span>
  )
}

/**
 * The strip's first row: the gauge as the schedule's picker names it, a chip
 * listing every gauge a pass reaches, beside the pass's number, cycle, and
 * day. A component of its own, so a setting moving never draws the picker's
 * list again. A pick reads the gauge's pass and zooms into its drawing.
 */
const Place = defineComponent({
  name  : 'PassPlace',
  props : {
    reading: { required: true, type: Object as PropType<Reading> }
  },

  setup(props) {
    const zoom = useZoom()
    return () => (
      <div class={PARTS.place()}>
        <div class={PARTS.at()}>
          <span class={PARTS.name()}>Gauge</span>
          <Menu
            dressed={CHIP}
            groups={GROUPS}
            label='pick another gauge'
            onUpdate:picked={(key: string) => { void zoom.go(props.reading, key) }}
            picked={props.reading.station.value}
          />
        </div>
        {passLine(props.reading)}
      </div>
    )
  }
})

/**
 * A switch for each surface type, each its own tile carrying its surface's
 * hue along its foot, dressed in `tile`.
 */
function surfaced(settings: pass.Settings, flip: (surface: string, on: boolean) => void, tile: string): VNode {
  return (
    <div aria-label='Surfaces' class={[PARTS.groove(), PARTS.surfaces()]} role='group'>
      {Object.entries(SURFACE).map(([surface, { hue, named }]) =>
    <Switch
                  class={[tile, PARTS.toggled()]}
                  dressed={{ control: `${PARTS.hue()} ${HUED[hue]}`, thumb: PARTS.fill() }}
                  on={settings.surfaces.includes(surface)}
                  onUpdate:on={(on: boolean) => { flip(surface, on) }}
                  tile
                  title={surface.replaceAll('_', ' ')}
                >
                  {{ default: () => named }}
                </Switch>)}
    </div>
  )
}

/**
 * The widget on the heights page with its settings packed into one strip
 * across the plate's head over a frame holding the coast's map, one Level 2
 * pass at a gauge reduced to one height under the settings a reader moves.
 * The frame opens on the map with the gauges as pins, and a press near a pin
 * or a pick in the strip's chip reads that gauge's pass, the one whose height
 * stands nearest the median of its passes' heights, starts it again from its
 * own defaults, and zooms into its drawing: the pass's cells around the gauge
 * beside the usable samples stacked in bins about the height, the height and
 * the bootstrap's reach read out above them, and its uncertainties across the
 * foot. The settings open on the default each takes in `tidemark run`, and a
 * beat after a setting stops moving the widget reads the reduction under the
 * new settings, which `Gauged.reductionOf` makes once for each, while the
 * reach ring glides to the new radius and each sample the change takes or
 * gives goes or comes at its moment, its bead flying between its cell and its
 * bin.
 */
export const PassHeights = defineComponent({
  name: 'PassHeights',

  setup() {
    provideZoom()
    const reading  = useReading()
    const settings = reading.settings
    const chosen   = toRef(settings, 'reduction')
    const choice   = new Choice(chosen, REDUCTIONS)
    const tile     = PARTS.tile()
    const { coast, fewest, radius } = HEIGHTS.settings
    const sliders: [keyof pass.Settings & ('coast' | 'fewest' | 'radius'), Dragged][] = [
      ['radius', { label: 'Radius', max: pass.PASS.radius, min: radius.min, shown: value => `${(value / 1000).toFixed(2)} km`, step: radius.step }],
      ['coast', { label: 'From coast', max: coast.max, min: 0, shown: value => `${value} m`, step: coast.step }],
      ['fewest', { label: 'Fewest samples', max: fewest.max, min: fewest.min, shown: String, step: fewest.step }]
    ]
    const flip = (surface: string, on: boolean): void => {
      settings.surfaces = on ? [...settings.surfaces, surface].toSorted() : settings.surfaces.filter(kept => kept !== surface)
    }
    return () => (
      <div class={PARTS.base()}>
        <div aria-label="The selection's settings" class={PARTS.settings()} role='group'>
          <Place reading={reading} />
          {surfaced(settings, flip, tile)}
          {reductionChoice(chosen, choice, tile)}
          {sliders.map(([name, dragged]) => <Slider
                                             dragged={dragged}
                                             onUpdate:value={(value: number) => { settings[name] = value }}
                                             value={settings[name]}
                                           />)}
        </div>
        <ZoomFrame reading={reading} />
      </div>
    )
  }
})
