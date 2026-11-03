import { markKey }      from '@tidemark/kit/chrome'
import { Grip, leftAt } from '@tidemark/kit/controls'
import { flag }         from '@tidemark/kit/drawing'
import { tv }           from 'tailwind-variants/lite'
import { type PropType, type Ref, type VNode, type WritableComputedRef, computed, defineComponent, mergeProps, ref } from 'vue'

import { type Stop, toneOf } from '../../../../lib/shared/gauges/lanes/route.ts'
import { STEPS, spoken }     from '../../../../lib/shared/gauges/lanes/steps.ts'
import type { Reading }      from './reading.ts'

/**
 * The parts of the strip and of the key above it: the key's swatches, a line
 * running from the plain line into the color of each answer and the dashes of
 * a branch the route leaves out, and the strip's play button, its track along
 * a rail, a mark for each step of the route, the window over the step the dot
 * stands at, and the count beneath.
 */
const PARTS = tv({
  slots: {
    count : 'tm-caps col-span-full text-quiet',
    rail  : 'absolute inset-x-0 top-16 bottom-auto h-1.4 bg-rule',
    strip : 'grid grid-cols-mark items-center gap-x-12 gap-y-4 border-b border-rule px-14 pt-4 pb-8',
    tick  : 'absolute rounded-1',
    track : 'relative mx-14 h-34 cursor-pointer',

    play: [
      'tm-caps min-w-80 cursor-pointer rounded-pill border border-rule bg-raised px-11 py-5 text-link hover:border-link',
      'motion-safe:transition-colors motion-safe:duration-hover'
    ],

    swatch: 'w-30 rounded-2',

    window: [
      'absolute top-3 -ml-10 box-border h-28 w-20 rounded-3 border-1.6 border-ink wash-ink/5 focus-visible:outline-2',
      'focus-visible:outline-offset-2 focus-visible:outline-link'
    ]
  },

  variants: {
    swatch: {
      no  : { swatch: 'h-2.2 bg-linear-90/srgb raised-from-ink/72 to-apricot-shown to-60%' },
      off : { swatch: 'h-1.8 dashes-ink/24' },
      yes : { swatch: 'h-2.2 bg-linear-90/srgb raised-from-ink/72 to-link to-60%' }
    },

    tick: {
      erddap : { tick: 'top-7 -ml-1 h-20 w-2 bg-seacaller-shown' },
      no     : { tick: 'top-12.5 -ml-4.5 size-9 rotate-45 bg-apricot-shown' },
      step   : { tick: 'top-10 -ml-1 h-14 w-2 raised-ink/72' },
      yes    : { tick: 'top-12.5 -ml-4.5 size-9 rotate-45 bg-link' }
    }
  }
})

/**
 * What the drawing's lines stand for, a line in the color of each answer and
 * the dashed line of a branch the route does not take, stacked at the end of
 * the bar that stays in view while the drawing scrolls past.
 */
export const lanesKey = (): VNode => markKey('static gap-3.2 *:px-1.6 *:py-3.2', [
  { ink: 'var(--tm-link)', mark: <i class={PARTS({ swatch: 'yes' }).swatch()} data-swatch='yes' />, name: 'Yes' },
  { ink: 'var(--tm-apricot-text)', mark: <i class={PARTS({ swatch: 'no' }).swatch()} data-swatch='no' />, name: 'No' },
  { ink: 'var(--tm-quiet)', mark: <i class={PARTS({ swatch: 'off' }).swatch()} data-swatch='off' />, name: 'Not taken' }
])

/**
 * The grip on the step the dot stands at, which a drag sets to the step under
 * the pointer along the track and the keys step one at a time, beside the
 * step it holds, which settles on a whole step once a sweep of the track ends.
 *
 * Args:
 *   reading : What the lanes show at this moment.
 *   track   : The track the window slides along.
 *   last    : The index of the route's last step, at least one.
 */
function gripped(reading: Reading, track: Ref<HTMLElement | undefined>, last: () => number): { grip: Grip, step: WritableComputedRef<number> } {
  const { run } = reading
  const step    = computed({
    get : () => run.step.value,
    set : to => { run.seek(grip.sweeping.value ? Math.round(to) : to, grip.sweeping.value) }
  })
  const grip = new Grip(step, {
    label : 'The step of the route the dot stands at',
    min   : 0,
    step  : 1,

    get max() {
      return last()
    },

    fromPointer: event => {
      const box = track.value!.getBoundingClientRect()
      return (event.clientX - box.left) / (box.width || 1) * last()
    },

    valueText: at => {
      const { stops } = reading.route.value
      const stop      = stops[Math.round(at)]
      return stop ? `Step ${Math.round(at) + 1} of ${stops.length}, ${spoken(stop.step)}` : ''
    }
  })
  return { grip, step }
}

/**
 * One mark on the strip for each step of the route, a diamond in the color of
 * the answer a question gives, and a tick for every other step, taller where
 * the step asks the ERDDAP.
 */
function tick(stop: Stop, share: number): VNode {
  const step = STEPS[stop.step]
  const kind = step.kind === 'ask' ? toneOf(stop.yes) as 'no' | 'yes' : step.where === 'erddap' ? 'erddap' : 'step'
  return <i class={PARTS({ tick: kind }).tick()} data-tick={kind} key={stop.seat} style={{ left: leftAt(share) }} />
}

/**
 * The route as one strip above the drawing, a mark for each step it takes and
 * a window over the step the dot stands at, which a reader drags, presses the
 * strip to move, or steps with the keys, beside the button that plays the dot
 * down the route, pauses it, and plays it again once it has landed.
 */
export const RouteStrip = defineComponent({
  name  : 'RouteStrip',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    const { run }        = props.reading
    const track          = ref<HTMLElement>()
    const last           = (): number => Math.max(props.reading.route.value.stops.length - 1, 1)
    const { grip, step } = gripped(props.reading, track, last)

    return () => {
      const { stops } = props.reading.route.value
      const label     = run.playing.value ? 'Pause' : run.landed ? 'Replay' : 'Play'
      return (
        <div class={PARTS().strip()}>
          <button class={PARTS().play()} data-play='' onClick={run.toggle} type='button'>{label}</button>
          <div {...mergeProps(grip.track, { class: PARTS().track(), ref: track })} data-track=''>
            <i class={PARTS().rail()} />
            {stops.map((stop, index) => tick(stop, index / last()))}
            <div
              {...mergeProps(grip.slider, { class: PARTS().window() })}
              data-dragged={flag(grip.dragging.value)}
              style={{ left: leftAt(step.value / last()) }}
            />
          </div>
          <span aria-hidden='true' class={PARTS().count()} data-count=''>
            {`Step ${Math.round(step.value) + 1} of ${stops.length}`}
          </span>
        </div>
      )
    }
  }
})
