import { inline }                                     from '@tidemark/kit/chrome'
import { flag }                                       from '@tidemark/kit/drawing'
import { tv }                                         from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent } from 'vue'

import { LANED }         from '../../../../lib/shared/gauges/lanes/icons.ts'
import type { Stop }     from '../../../../lib/shared/gauges/lanes/route.ts'
import { askable }       from '../../../../lib/shared/gauges/lanes/situation.ts'
import * as steps        from '../../../../lib/shared/gauges/lanes/steps.ts'
import { glyph, iconed } from '../../../shared/glyph.tsx'
import type { Reading }  from './reading.ts'

/**
 * The parts of the route as one column: each step under the name of its
 * lane, a line down the gutter running into the step from the color of the
 * answer that led there and on toward the next step faintly, and a card
 * bordered in that color, a question's card rounder and slanted, with its two
 * answers stacked at its right end.
 */
const PARTS = tv({
  slots: {
    answers : 'grid grid-rows-2 self-stretch border-l raised-edge-ink/24',
    glyph   : 'size-14 flex-none overflow-visible fill-none stroke-current stroke-1.3',
    icon    : 'mt-3',
    lights  : 'pen-seacaller-shown stroke-2',
    said    : '*:not-italic',
    spine   : 'mx-14 mt-4 mb-14 list-none p-0',
    where   : 'tm-caps mb-4 flex items-center gap-6',

    card: 'border-1.6 border-transparent text-15.2/1.38',

    reply: 'tm-caps cursor-pointer p-0 not-italic disabled:cursor-default',

    stop: [
      'relative m-0 pb-12 pl-16 before:absolute before:-top-12 before:left-5 motion-safe:transition-opacity',
      'before:h-30 before:w-2 before:rounded-1 after:absolute after:top-18 after:bottom-0 after:left-5 after:w-2',
      'after:rounded-1 after:raised-ink/24 first:before:hidden last:after:hidden'
    ]
  },

  variants: {
    ahead : { true: { stop: 'opacity-50' } },
    asks  : {
      false : { card: 'grid grid-cols-step items-start gap-x-9 gap-y-4 rounded-8 px-11 py-9' },
      true  : { card: 'grid grid-cols-question items-center gap-x-9 gap-y-4 overflow-hidden rounded-18 py-0 pr-0 pl-11 italic', said: 'self-center py-10' }
    },
    current : { true: { card: 'circled-ink/30' } },
    erddap  : { false: { where: 'text-quiet' }, true: { where: 'text-seacaller-shown' } },

    icon: {
      apricot : { icon: 'text-apricot-shown' },
      line    : { icon: 'raised-text-ink/72' },
      link    : { icon: 'text-link' },
      sea     : { icon: 'text-seacaller-shown' }
    },

    reply: {
      no       : { reply: 'border-0 border-t raised-edge-ink/24 raised-apricot-shown/14 text-apricot-text' },
      'no-off' : { reply: 'border-0 border-t raised-edge-ink/24 raised-apricot-shown/14 raised-text-ink/50' },
      'no-on'  : { reply: 'border-0 border-t raised-edge-ink/24 bg-apricot-text text-raised' },
      yes      : { reply: 'border-0 raised-link/11 text-link' },
      'yes-off': { reply: 'border-0 raised-link/11 raised-text-ink/50' },
      'yes-on' : { reply: 'border-0 bg-link text-raised' }
    },

    tone: {
      no    : { card: 'from-apricot-shown raised-to-apricot-shown/48 rimmed-apricot-shown/9', stop: 'before:bg-linear-to-b/srgb before:raised-from-ink/72 before:to-apricot-shown' },
      off   : { card: 'raised-from-ink/72 raised-to-ink/72 rimmed-raised/50', stop: 'before:raised-ink/72' },
      plain : { card: 'raised-from-ink/72 raised-to-ink/72 rimmed-raised/50', stop: 'before:raised-ink/72' },
      yes   : { card: 'from-link raised-to-link/50 rimmed-link/7', stop: 'before:bg-linear-to-b/srgb before:raised-from-ink/72 before:to-link' }
    }
  }
})

/**
 * The color a step's card draws its icon in, the sea's for work at the
 * ERDDAP and otherwise the color of the answer that led the route into it.
 */
const HUED = { no: 'apricot', off: 'line', plain: 'line', yes: 'link' } as const

/**
 * A question's two answers down the right end of its card, the one taken
 * filled, and the other one a reader may press to take instead.
 */
function answers(stop: Stop, reading: Reading): VNode {
  return (
    <div class={PARTS().answers()}>
      {[true, false].map(yes => {
        const taken = stop.yes === yes
        const shut  = taken || !askable(stop.step)
        const word  = yes ? 'yes' : 'no'
        return (
          <button
            aria-pressed={taken}
            class={PARTS({ reply: taken ? `${word}-on` : shut ? `${word}-off` : word }).reply()}
            data-answer={word}
            data-taken={flag(taken)}
            disabled={shut}
            onClick={() => { reading.take(stop.seat) }}
            type='button'
          >
            {yes ? 'YES' : 'NO'}
          </button>
        )
      })}
    </div>
  )
}

/**
 * One step of the route under the name of its lane, as a card bordered in the
 * color of the answer that led the route into it, faded ahead of the step the
 * run has reached.
 */
function stopped(stop: Stop, index: number, reading: Reading): VNode {
  const step    = steps.STEPS[stop.step]
  const reached = reading.run.reached.value
  const tone    = reading.route.value.tone(stop.seat)
  const erddap  = step.where === 'erddap'
  const asks    = step.kind === 'ask'
  const icon    = erddap ? 'sea' : HUED[tone]
  const parts   = PARTS({ ahead: index > reached, asks, current: index === reached, erddap, icon, tone })
  return (
    <li
      class={parts.stop()}
      data-ahead={flag(index > reached)}
      data-current={flag(index === reached)}
      data-kind={step.kind}
      data-tone={tone}
      key={stop.seat}
    >
      <span class={parts.where()} data-where={step.where}>
        {glyph(LANED[step.where], { icon: parts.glyph(), lights: parts.lights() })}
        {steps.NAMED[step.where]}
      </span>
      <div class={parts.card()}>
        {iconed(step.icon, { icon: `${parts.glyph()} ${parts.icon()}`, lights: parts.lights() })}
        <span class={parts.said()}>{inline(step.lines.join(' '))}</span>
        {asks ? answers(stop, reading) : null}
      </div>
    </li>
  )
}

/**
 * The route alone as one column, for a column too narrow to read the lanes
 * in, each step under the name of the lane its work happens in.
 */
export const RouteSpine = defineComponent({
  name  : 'RouteSpine',
  props : { reading: { required: true, type: Object as PropType<Reading> } },

  setup(props) {
    return () => (
      <ol class={PARTS().spine()}>
        {props.reading.route.value.stops.map((stop, index) => stopped(stop, index, props.reading))}
      </ol>
    )
  }
})
