import { Choice, Filter, Grip, Menu, Meter, Pager, Stack, Switch, leftAt } from '@tidemark/kit/controls'
import * as svg                    from '@tidemark/kit/drawing'
import { useCycleList, useVModel } from '@vueuse/core'
import { type Ref, type VNode, computed, defineComponent, ref } from 'vue'

import { contrast } from '../../../../lib/shared/identity/color.ts'
import * as palette from '../../../../lib/shared/identity/palette.ts'
import { offered }  from '../../../shared/places.ts'
import { tile }     from '../series/series.tsx'
import { FilterGauges, KeepOrDrop, KeyFold, LinearRadius, ModalSheet, ThreeSteps, ThreeViews } from './more-controls.tsx'
import { PARTS, PLACED, type Scened, ringed, stepping, swatch, useParts } from './parts.tsx'

const HUES    = ['toronto', 'seacaller', 'celadon', 'ube'] as const
const SCHEMES = ['Light', 'Both', 'Dark'] as const
const FACTS   = [['Station', 'station'], ['Operator', 'operator'], ['Vendor', 'vendor'], ['Sensor', 'sensor'], ['Datum', 'datum']] as const
const PAGES   = ['Fetch', 'Match', 'Compare', 'Publish'] as const
const KM      = { max: 60, min: 5 } as const
const LAYERS  = ['One short line.', 'A second layer holding a longer line, which wraps onto a second row where the well runs narrow.', 'A third.'] as const

type Hue = (typeof HUES)[number]

/**
 * A row of the options `choice` picks among, each a label holding its radio
 * and drawn by `face`, named for a screen reader by `named`.
 */
const picking = <T extends string>(choice: Choice<T>, options: readonly T[], label: string, face: (option: T) => VNode | string, named: (option: T) => string): VNode =>
  (
    <div {...choice.group} aria-label={label} class={PARTS.row()}>
      {options.map(option =>
        (
          <label {...choice.option(option)} class={PARTS.tile()}>
            {choice.radio(option, { 'aria-label': named(option) })}
            {face(option)}
          </label>
        ))}
    </div>
  )

/**
 * The meter reading `hue`'s contrast on Cararra.
 */
const metered = (hue: Hue): VNode =>
  (
    <Meter
      label={`${palette.NAMES[hue]} on Cararra`}
      ratio={contrast(palette.PALETTE[hue], palette.PALETTE.ground).ratio}
      thresholds={palette.CONTRASTS}
    />
  )

/**
 * A radius a reader drags, presses, or steps between 5 and 60 kilometers,
 * read out above its track.
 */
const Radius = defineComponent({
  emits : ['update:km'],
  props : { km: { required: true, type: Number } },
  setup(props, { emit }) {
    const km    = useVModel(props, 'km', emit) as Ref<number>
    const track = ref<HTMLElement>()
    const grip  = new Grip(km, {
      fromPointer: (event) => {
        const { left, width } = track.value!.getBoundingClientRect()
        return Math.round(svg.lerp(KM.min, KM.max, svg.clamp((event.clientX - left) / width)))
      },
      ...KM, label: 'Radius', pans: true, step: 1, valueText: value => `${value} km`
    })
    return () => (
      <div class={PARTS.well()}>
        <div class={PARTS.head()}>
          <span class={PARTS.caps()}>Radius</span>
          <code class='tabular-nums'>{`${km.value} km`}</code>
        </div>
        <div
          {...grip.track}
          class='relative h-8 cursor-pointer rounded-4 bg-raised ring-1 ring-rule'
          ref={track}
        >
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
 * A filter naming the gauge and the radius about it in its own head, beside
 * a key of the ring's hues, whose card sets the radius, bound to `km`.
 */
const ringFilter = (name: string, km: Ref<number>): VNode => (
  <Filter detail={`${km.value} km about it`} label='Filter: change the radius'
    marks={HUES.map(hue => ({
      mark : (
        <span class='tm-mark-key-mark'>
          <svg viewBox='0 0 18 18'><circle cx='9' cy='9' fill={palette.swatch(hue)} r='6' /></svg>
        </span>
      ),
      name : palette.NAMES[hue]
    }))}
    title={name} width={300}>
    {{ default: () => <Radius km={km.value} onUpdate:km={(value: number) => { km.value = value }} /> }}
  </Filter>
)

/**
 * The controls a gauge's widget sets around its plate: a menu picking the
 * gauge from the gathering the schedule page offers, the Identity page's own
 * switch for the first chart series, a grip sizing the ring around the gauge,
 * a filter in the plate's head opening the same grip,
 * a choice of the ring's hue beside a meter reading that hue's contrast, and a
 * pager stepping through the facts the catalog keeps on the gauge, one at a
 * time in a stack, alongside the kit's accordion, collapsible, combobox,
 * dialog, linear slider, tabs, and toggle group.
 */
const Controls = defineComponent({
  setup() {
    const part    = useParts()
    const groups  = offered(true)
    const picked  = ref(groups[0]!.options[0]!.key)
    const series  = ref(true)
    const radius  = ref(20)
    const hue     = ref<Hue>('toronto')
    const hues    = new Choice(hue, HUES)
    const fact    = ref<string>(FACTS[0][0])
    const station = computed(() => PLACED.flatMap(one => one.site).find(one => one.station === picked.value) ?? PLACED[0]!.site[0]!)
    const known   = computed(() => FACTS.filter(([, field]) => station.value[field] !== null))
    const pick    = (key: string): void => {
      picked.value = key
      fact.value   = FACTS[0][0]
    }
    return () => (
      <div class={PARTS.scene()}>
        {part('menu', <Menu groups={groups} label='Gauge' onUpdate:picked={pick} picked={picked.value} />)}
        {part('switch', tile(palette.SERIES[0]!, series.value, 0, (on: boolean) => { series.value = on }))}
        <div class={[PARTS.plate(), 'row-span-4 @max-460:row-span-1']}>
          {ringed(station.value, radius.value, palette.swatch(hue.value))}
        </div>
        {part('grip', <Radius km={radius.value} onUpdate:km={(km: number) => { radius.value = km }} />)}
        {part('slider', <LinearRadius km={radius.value} onUpdate:km={(km: number) => { radius.value = km }} />)}
        {part('filter', ringFilter(station.value.name, radius))}
        {part('choice', <div class={PARTS.head()}>
          <span class={PARTS.caps()}>Ring</span>
          {picking(hues, HUES, 'Ring', swatch, name => palette.NAMES[name])}
        </div>)}
        {part('meter', metered(hue.value))}
        {part('pager', <Pager
          items={known.value.map(([name]) => name)}
          label='Facts on the gauge'
          onUpdate:shown={(shown: string) => { fact.value = shown }}
          shown={fact.value}
        />)}
        {part('stack', <Stack shown={fact.value}>
          {{ default: () => known.value.map(([name, field]) => <p class={PARTS.said()} key={name}>{String(station.value[field])}</p>) }}
        </Stack>, PARTS.full())}
        {part('accordion', <ThreeSteps />)}
        {part('collapsible', <KeyFold />)}
        {part('combobox', <FilterGauges />)}
        {part('dialog', <ModalSheet />)}
        {part('tabs', <ThreeViews />)}
        {part('toggle-group', <KeepOrDrop />)}
      </div>
    )
  }
})

/**
 * A row of options a reader picks one of, for the choice's examples.
 */
const picked = <T extends string>(options: readonly T[], label: string, face: (option: T) => VNode | string, named: (option: T) => string) => defineComponent({
  setup() {
    const choice = new Choice(ref(options[0]!) as Ref<T>, options)
    return () => picking(choice, options, label, face, named)
  }
})

export const CONTROLS: Scened = {
  scene    : Controls,
  examples : {
    accordion   : { 'Three Steps': ThreeSteps },
    choice      : {
      'Swatches'     : picked(HUES, 'Hues', swatch, name => palette.NAMES[name]),
      'Three Across' : picked(SCHEMES, 'Schemes', scheme => scheme, scheme => scheme)
    },
    collapsible : { 'A Key Fold': KeyFold },
    combobox    : { 'Filter Gauges': FilterGauges },
    dialog      : { 'A Modal Sheet': ModalSheet },
    filter      : {
      'A Radius in the Head': defineComponent({
        setup() { const km = ref(20); return () => ringFilter('Portland, ME', km) }
      })
    },
    grip: {
      'A Radius': defineComponent({
        setup() { const km = ref(20); return () => <Radius km={km.value} onUpdate:km={(value: number) => { km.value = value }} /> }
      })
    },
    menu: {
      'Gauges by Passes': defineComponent({
        setup() {
          const groups = offered(true)
          const shown  = ref(groups[0]!.options[0]!.key)
          return () => <Menu groups={groups} label='Gauge' onUpdate:picked={(key: string) => { shown.value = key }} picked={shown.value} />
        }
      })
    },
    meter: {
      'Contrast on Cararra': defineComponent({
        setup() {
          const hue = useCycleList([...HUES])
          return () => <div class={PARTS.well()}>{metered(hue.state.value)}{stepping('Next color', () => { hue.next() })}</div>
        }
      })
    },
    pager: {
      'Four Pages': defineComponent({
        setup() {
          const shown = ref<string>(PAGES[0])
          return () => (
            <div class={PARTS.well()}>
              <Pager items={PAGES} label='Four pages' onUpdate:shown={(page: string) => { shown.value = page }} shown={shown.value} />
              <p class={PARTS.said()}>{`The ${shown.value.toLowerCase()} page`}</p>
            </div>
          )
        }
      })
    },
    slider: {
      'Linear Reach': defineComponent({
        setup() { const km = ref(20); return () => <LinearRadius km={km.value} onUpdate:km={(value: number) => { km.value = value }} /> }
      })
    },
    stack: {
      'Three Layers': defineComponent({
        setup() {
          const layer = useCycleList([...LAYERS])
          return () => (
            <div class={PARTS.well()}>
              <Stack shown={layer.state.value}>{{ default: () => LAYERS.map(line => <p class={PARTS.said()} key={line}>{line}</p>) }}</Stack>
              {stepping('Next layer', () => { layer.next() })}
            </div>
          )
        }
      })
    },
    switch: {
      'Off and On': defineComponent({
        setup() {
          const on = ref(false)
          return () => <Switch on={on.value} onUpdate:on={(now: boolean) => { on.value = now }}>{{ default: () => 'Gauge names' }}</Switch>
        }
      })
    },
    tabs           : { 'Three Views': ThreeViews },
    'toggle-group' : { 'Keep or Drop': KeepOrDrop }
  }
}
