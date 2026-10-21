import { type Ref, type VNode, defineComponent, h, onMounted, ref, useId, watch } from 'vue'

import { type Length, tone } from '../../../lib/shared/drawing/paint.ts'
import * as network          from '../../../lib/shared/network/schemas.ts'
import * as water            from '../../../lib/shared/network/water.ts'
import { Choice }            from '../../controls/choice.ts'
import { Grip }              from '../../controls/grip.ts'
import { Stack }             from '../../controls/stack.ts'
import { spelled }           from '../front/strip/key.ts'
import * as rigged           from './rig.ts'

/**
 * One bar of the upright gauge, in its length's hue with its letter, hatched
 * where the way drawn leaves that length to follow from the other two.
 */
const bar = (letter: Length, known: boolean): VNode => h('span', {
  'class'    : ['tm-establish-bar', tone(letter), { 'tm-establish-follows': !known }],
  'data-bar' : letter
}, [spelled(letter)])

/**
 * The upright gauge, `z` as one bar from the datum to the sensor's face beside
 * `d` over `h`, each at the drawing's own scale, so its ends stand level with
 * the drawing's.
 */
const gauge = (known: network.Way['known'], bars: Ref<HTMLElement | undefined>): VNode => h('div', {
  'aria-hidden' : 'true',
  'class'       : 'tm-establish-gauge',
  'ref'         : bars,
  'style'       : {
    '--tm-establish-datum' : network.ORBITED.datum / network.ORBITED.height,
    '--tm-establish-face'  : water.FACE / network.ORBITED.height
  }
}, [
  h('div', { class: 'tm-establish-column' }, [bar('z', known.z)]),
  h('div', { class: 'tm-establish-column tm-establish-pair' }, [bar('d', known.d), bar('h', known.h)])
])

/**
 * The grip the water moves by, read from where a pointer stands down the
 * drawing in `frame` and held to the water's reach, as a share of the way from
 * the datum up to the sensor in percent.
 */
const gripOf = (percent: Ref<number>, frame: Ref<HTMLElement | undefined>): Grip => new Grip(percent, {
  fromPointer : event => {
    const box = frame.value!.getBoundingClientRect()
    return water.shareAt((event.clientY - box.top) / box.height * network.ORBITED.height) * 100
  },
  label       : 'The water at the gauge',
  max         : Math.round(water.shareAt(water.HIGH) * 100),
  min         : Math.round(water.shareAt(water.LOW) * 100),
  step        : network.WATER.step,
  valueText   : value => `The water stands ${Math.round(value)} percent of the way up to the sensor`
})

/**
 * Words with each length's letter set as the drawings set it.
 */
const lettered = (text: string): (string | VNode)[] =>
  text.split(/\b([dhz])\b/u).map((part, index) => index % 2 ? spelled(part as Length) : part)

/**
 * The switch between the ways, each naming in small capitals what it does to
 * which length and then itself, with a thumb sliding between them.
 */
const switchOf = (choice: Choice<water.WayName>, at: water.WayName): VNode => h('div', {
  ...choice.group,
  'aria-label' : 'How the sensor’s elevation is established',
  'class'      : 'tm-establish-switch',
  'data-at'    : at
}, [
  h('span', { 'aria-hidden': 'true', 'class': 'tm-establish-thumb' }),
  ...water.WAY_NAMES.map(way => {
    const { does, letter, title } = network.WAYS[way]
    return h('button', { ...choice.option(way), class: 'tm-establish-option', type: 'button' }, [
      h('span', { class: 'tm-caps' }, [does, ' ', spelled(letter)]),
      h('span', { class: 'tm-establish-title' }, title)
    ])
  })
])

/**
 * Writes where the water stands onto the grip and the gauge's bars on every
 * frame it moves, each as a place the frame writes rather than one it builds.
 */
function following(moving: rigged.Moving, knob: HTMLElement, bars: HTMLElement): void {
  const [height, reading] = (['h', 'd'] as const).map(letter =>
    bars.querySelector<HTMLElement>(`[data-bar="${letter}"]`)!.style)
  moving.follow(at => {
    knob.style.top  = water.percentOf(at / network.ORBITED.height)
    height!.height  = water.percentOf(water.shareAt(at))
    reading!.height = water.percentOf(1 - water.shareAt(at))
  })
}

/**
 * Two Ways to Establish z, a switch between a survey crew fixing `z` and a
 * SWOT pass reading `h` over the page's own measurement chain, beside an
 * upright gauge of `z` against `h` and `d` at the drawing's own scale, over
 * the drawn way's caption. A reader moves the water by its grip alone, which
 * takes the arrow keys as well, Home sending it to the datum and End to the
 * sensor, and the drawing and the gauge's bars ease after it. Nothing in the
 * drawing is selectable, so a drag never highlights the page. The water rests
 * whenever the switch is not `shown`, and the switch says it has been `used`
 * once a reader picks a way or moves the water.
 */
export const EstablishZ = defineComponent({
  name  : 'EstablishZ',
  props : { shown: { default: true, type: Boolean } },
  emits : { used: (way: water.WayName) => water.WAY_NAMES.includes(way) },

  setup(props, { emit }) {
    const scope   = useId()
    const way     = ref<water.WayName>('crew')
    const choice  = new Choice(way, water.WAY_NAMES)
    const frame   = ref<HTMLElement>()
    const bars    = ref<HTMLElement>()
    const percent = ref(Math.round(water.shareAt(network.ORBITED.water) * 100))
    const moved   = ref(false)
    const moving  = rigged.useWater(network.ORBITED.water)
    const grip    = gripOf(percent, frame)
    watch(percent, now => {
      moved.value = true
      moving.to(water.waterAt(now))
      emit('used', way.value)
    })
    watch(way, now => { emit('used', now) })
    watch(() => props.shown, shown => { if (!shown) moving.settle() })
    // The grip's element is the slider's own, which the grip holds for the focus it moves there.
    onMounted(() => { following(moving, frame.value!.querySelector('.tm-establish-grip')!, bars.value!) })

    return (): VNode => h('div', { class: 'tr tm-establish' }, [
      switchOf(choice, way.value),
      h('div', { class: 'tm-establish-row' }, [
        h('div', { class: 'tm-establish-water', ref: frame }, [
          h(Stack, { shown: way.value }, () => water.WAY_NAMES.map(one =>
            h(rigged.WayDrawing, { follow: moving.follow, key: one, scope: `${scope}-${one}`, way: one }))),
          h('span', {
            ...grip.slider,
            ...grip.track,
            class: ['tm-establish-grip', { 'tm-establish-moved': moved.value }]
          }, [h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-establish-words' }, 'Drag the water')])
        ]),
        gauge(network.WAYS[way.value].known, bars)
      ]),
      h(Stack, { class: 'tm-establish-caption', shown: way.value }, () => water.WAY_NAMES.map(one =>
        h('p', { key: one }, lettered(network.WAYS[one].caption))))
    ])
  }
})
