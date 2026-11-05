import { Choice, Grip, Stack }                                    from '@tidemark/kit/controls'
import * as svg                                                   from '@tidemark/kit/drawing'
import { tv }                                                     from 'tailwind-variants/lite'
import { type Ref, type VNode, defineComponent, onMounted, ref, useId, watch } from 'vue'

import { type Length, tone } from '../../../lib/shared/drawing/paint.ts'
import * as network          from '../../../lib/shared/network/schemas.ts'
import * as water            from '../../../lib/shared/network/water.ts'
import { spelled }           from '../../shared/readings.tsx'
import * as rigged           from './rig.tsx'

/**
 * The parts of Two Ways to Establish z, a switch between the two ways over the
 * page's own measurement chain beside an upright gauge of its lengths, over the
 * drawn way's caption, none of it selectable, so a drag of the water's grip
 * never highlights the page. The switch slides its thumb between the two ways,
 * each naming in small capitals what it does to which length and then itself in
 * the display face. The grip sits on the waterline, a quiet ring until a
 * pointer reaches it or the focus rests on it, when it lifts and names itself,
 * the name staying until a reader first moves the water. The upright gauge sets
 * `z` as one bar from the datum to the sensor's face and `h` and `d` stacked
 * beside it, each bar a wash of its length's hue that a length following from
 * the other two hatches over. In First Soundings' window the widget stands on
 * no margin of its own, its drawing narrower and its caption smaller.
 */
const PARTS = tv({
  slots: {
    bar     : 'relative flex min-h-0 items-center justify-center overflow-hidden rounded-5 shadow-rim *:relative',
    base    : 'flex flex-col gap-8 select-none',
    caps    : 'caps',
    caption : 'm-0 text-center text-pretty text-quiet',
    column  : 'absolute flex w-26 flex-col gap-3',
    gauge   : 'relative w-58 flex-none',
    letter  : 'tracking-0 normal-case',
    row     : 'flex min-w-0 items-stretch justify-center gap-14',
    switch  : 'relative grid grid-cols-2 rounded-10 wash-ink/6 p-3 shadow-groove',
    title   : 'font-title text-16/1.3 font-400',
    water   : 'relative min-w-0 shrink grow-0',

    grip: [
      'group absolute left-9/100 block size-26 -translate-1/2 cursor-grab rounded-pill bg-page shadow-frame',
      'before:absolute before:top-10 before:left-9 before:h-1.5 before:w-8 before:bg-quiet',
      'after:absolute after:top-14 after:left-9 after:h-1.5 after:w-8 after:bg-quiet',
      'duration-hover active:cursor-grabbing motion-safe:transition',
      'hover:scale-108 hover:shadow-grasp hover:outline-none',
      'focus-visible:scale-108 focus-visible:shadow-grasp focus-visible:outline-none'
    ],

    hatch: [
      'before:absolute before:inset-0 before:opacity-0 before:hatch',
      'before:duration-move before:motion-safe:transition-opacity'
    ],

    option: [
      'relative flex cursor-pointer flex-col items-center gap-1 rounded-8 px-10 pt-5 pb-6 text-quiet',
      'motion-safe:transition-colors on:text-ink',
      'data-focus-visible:outline-2 data-focus-visible:-outline-offset-1 data-focus-visible:outline-cashmere-text'
    ],

    thumb: [
      'absolute inset-y-3 left-3 rounded-8 bg-page shadow-frame',
      'duration-move motion-safe:transition-transform'
    ],

    words: [
      'pointer-events-none absolute top-1/2 rounded-4 bg-page px-7 pt-3 pb-2 whitespace-nowrap text-ink',
      '-translate-y-1/2 opacity-0 duration-hover motion-safe:transition-opacity',
      'group-hover:opacity-100 group-focus-visible:opacity-100'
    ]
  },

  variants: {
    at       : { crew: {}, pass: { thumb: 'translate-x-full' } },
    follows  : { true: { hatch: 'before:opacity-100' } },
    moved    : { true: { words: 'hidden' } },
    pair     : { false: { column: 'left-0' }, true: { column: 'left-30' } },
    picked   : { true: { caps: 'text-cashmere-text' } },
    whole    : { true: { bar: 'h-full' } },
    windowed : {
      false : { base: 'my-24', caption: 'text-15/1.45', water: 'basis-480' },
      true  : { base: 'my-0', caption: 'text-14/1.45', water: 'basis-304' }
    }
  }
})
/**
 * Where the grip's name stands, just past the grip's own edge, and how wide
 * the thumb stands, half the track.
 */
const PLACED = {
  thumb : { width: 'calc(50% - var(--tm-space-3))' },
  words : { left: 'calc(100% + var(--tm-space-8))' }
}
/**
 * Where the upright gauge's columns stand, from the sensor's face down to the
 * datum, each a share of the drawing's height.
 */
const SPAN = {
  bottom : svg.percent(1 - network.ORBITED.datum / network.ORBITED.height),
  top    : svg.percent(water.FACE / network.ORBITED.height)
}
/**
 * The ground each bar of the upright gauge lays inside its edge, its length's
 * hue washed out toward the clear.
 */
const WASHED = { backgroundColor: 'color-mix(in srgb, currentColor var(--tm-share-22), transparent)' }

/**
 * One bar of the upright gauge, in its length's hue with its letter, hatched
 * where the way drawn leaves that length to follow from the other two.
 */
const bar = (letter: Length, known: boolean): VNode => {
  const parts = PARTS({ follows: !known, whole: letter === 'z' })
  return (
    <span class={[parts.bar(), parts.hatch(), tone(letter)]} data-bar={letter} style={WASHED}>
      {spelled(letter)}
    </span>
  )
}

/**
 * The upright gauge, `z` as one bar from the datum to the sensor's face beside
 * `d` over `h`, each at the drawing's own scale, so its ends stand level with
 * the drawing's.
 */
const gauge = (known: network.Way['known'], bars: Ref<HTMLElement | undefined>): VNode => (
  <div aria-hidden='true' class={PARTS().gauge()} ref={bars}>
    <div class={PARTS({ pair: false }).column()} style={SPAN}>{bar('z', known.z)}</div>
    <div class={PARTS({ pair: true }).column()} style={SPAN}>{bar('d', known.d)}{bar('h', known.h)}</div>
  </div>
)

/**
 * How far up from the datum toward the sensor water `at` a height stands, in
 * whole percent.
 */
const percentAt = (at: number): number => Math.round(water.shareAt(at) * 100)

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
  max         : percentAt(water.HIGH),
  min         : percentAt(water.LOW),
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
const switchOf = (choice: Choice<water.WayName>, at: water.WayName): VNode => (
  <div {...choice.group} aria-label='How the sensor’s elevation is established' class={PARTS().switch()} data-at={at}>
    <span aria-hidden='true' class={PARTS({ at }).thumb()} style={PLACED.thumb} />
    {water.WAY_NAMES.map(way => {
      const { does, letter, title } = network.WAYS[way]
      const parts                   = PARTS({ picked: way === at })
      return (
        <label {...choice.option(way)} class={parts.option()}>
          {choice.radio(way)}
          <span class={parts.caps()}>{does} {spelled(letter, parts.letter())}</span>
          <span class={parts.title()}>{title}</span>
        </label>
      )
    })}
  </div>
)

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
 *
 * Args:
 *   shown    : Whether the widget stands on the screen.
 *   windowed : Whether it stands in First Soundings' window.
 */
export const EstablishZ = defineComponent({
  name  : 'EstablishZ',
  emits : { used: (way: water.WayName) => water.WAY_NAMES.includes(way) },

  props: {
    shown    : { default: true, type: Boolean },
    windowed : { default: false, type: Boolean }
  },

  setup(props, { emit }) {
    const scope   = useId()
    const way     = ref<water.WayName>('crew')
    const choice  = new Choice(way, water.WAY_NAMES)
    const frame   = ref<HTMLElement>()
    const bars    = ref<HTMLElement>()
    const percent = ref(percentAt(network.ORBITED.water))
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
    onMounted(() => { following(moving, frame.value!.querySelector('[role="slider"]')!, bars.value!) })

    return (): VNode => {
      const parts = PARTS({ moved: moved.value, windowed: props.windowed })
      return (
        <div class={['tr', parts.base()]}>
          {switchOf(choice, way.value)}
          <div class={parts.row()}>
            <div class={parts.water()} ref={frame}>
              <Stack shown={way.value}>
                {() => water.WAY_NAMES.map(one => (
                  <rigged.WayDrawing follow={moving.follow} key={one} scope={`${scope}-${one}`} way={one} />
                ))}
              </Stack>
              <span {...grip.slider} {...grip.track} class={parts.grip()}>
                <span aria-hidden='true' class={['caps', parts.words()]} style={PLACED.words}>Drag the water</span>
              </span>
            </div>
            {gauge(network.WAYS[way.value].known, bars)}
          </div>
          <Stack shown={way.value}>
            {() => water.WAY_NAMES.map(one => (
              <p class={parts.caption()} key={one}>{lettered(network.WAYS[one].caption)}</p>
            ))}
          </Stack>
        </div>
      )
    }
  }
})
