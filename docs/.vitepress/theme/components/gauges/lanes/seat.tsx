import { coded }         from '@tidemark/kit/chrome'
import { flag, fmt, xy } from '@tidemark/kit/drawing'
import { tv }            from 'tailwind-variants/lite'
import type { VNode }    from 'vue'

import { ICONED, LIGHTS } from '../../../../lib/shared/gauges/lanes/icons.ts'
import { PLAN }           from '../../../../lib/shared/gauges/lanes/plan.ts'
import type { Cap, Seat } from '../../../../lib/shared/gauges/lanes/seat.ts'
import { askable }        from '../../../../lib/shared/gauges/lanes/situation.ts'
import * as steps         from '../../../../lib/shared/gauges/lanes/steps.ts'
import type { Reading }   from './reading.ts'

/**
 * What an answer of a question shows: the answer the route takes, one a
 * reader may take instead, one that follows from the answers above it, or one
 * on a question the route never reaches.
 */
type Answered = 'fixed' | 'rest' | 'taken' | 'takes'

/**
 * The parts of a step's box on the plate. A box is filled and bordered in the
 * color of the answer that led the route into it, a yes in the link's and a
 * no in Apricot, its edge drawn along a gradient into a paler one, and its
 * edge thickening under the pointer and at the step the dot stands at where
 * no answer led into it. A box the route never reaches is faint, its words
 * hushed and its edge dashed, and a box ahead of the dot fades. A question's
 * answers sit down the right end of its box, the one taken filled, and one a
 * reader may take washed stronger under the pointer or the focus, which rings
 * it.
 */
const PARTS = tv({
  slots: {
    box     : 'fill-none motion-safe:transition-all motion-safe:duration-hover',
    code    : 'font-numerals text-11.8 not-italic',
    fill    : '',
    icon    : 'fill-none stroke-1.3',
    lights  : 'fill-none stroke-2',
    part    : 'motion-safe:transition-opacity',
    parting : 'fill-none raised-stroke-ink/24 stroke-1',
    replied : 'motion-safe:transition-colors motion-safe:duration-hover',
    seat    : 'group/seat motion-safe:transition-opacity',
    word    : 'pointer-events-none font-numerals text-9.8 font-500 tracking-0.08',
    words   : 'pointer-events-none text-13.4'
  },

  variants: {
    ahead : { true: { part: 'opacity-50' } },
    asks  : { true: { words: 'italic' } },
    dim   : { true: { seat: 'opacity-32' } },
    yes   : { false: {}, true: {} },

    answered: {
      fixed : { word: 'raised-fill-ink/50' },
      rest  : { replied: 'fill-raised', word: 'raised-fill-ink/50' },
      taken : { word: 'fill-raised' },
      takes : { replied: 'group-focus-visible/answer:stroke-ink group-focus-visible/answer:stroke-1.4' }
    },

    boxed: {
      current : { box: 'stroke-2.8' },
      plain   : { box: 'stroke-1.4 group-hover/seat:stroke-2.4' },
      toned   : { box: 'stroke-1.8' }
    },

    tone: {
      no    : { fill: 'raised-fill-apricot-shown/9', lights: 'stroke-seacaller-shown', words: 'fill-ink' },
      off   : { box: 'raised-stroke-ink/24 dash-guide', fill: 'fill-raised', lights: 'raised-stroke-ink/24', words: 'raised-fill-ink/50' },
      plain : { box: 'raised-stroke-ink/72', fill: 'fill-raised', lights: 'stroke-seacaller-shown', words: 'fill-ink' },
      yes   : { fill: 'raised-fill-link/7', lights: 'stroke-seacaller-shown', words: 'fill-ink' }
    }
  },

  compoundVariants: [
    { answered: ['fixed', 'takes'], class: { replied: 'raised-fill-link/11' }, yes: true },
    { answered: ['fixed', 'takes'], class: { replied: 'raised-fill-apricot-shown/14' }, yes: false },
    { answered: 'takes', class: { word: 'fill-link' }, yes: true },
    { answered: 'takes', class: { word: 'fill-apricot-text' }, yes: false },
    { answered: 'taken', class: { replied: 'fill-link' }, yes: true },
    { answered: 'taken', class: { replied: 'fill-apricot-text' }, yes: false },
    {
      answered : 'takes',
      class    : { replied: 'group-hover/answer:raised-fill-link/26 group-focus-visible/answer:raised-fill-link/26' },
      yes      : true
    },
    {
      answered : 'takes',
      class    : { replied: 'group-hover/answer:raised-fill-apricot-shown/30 group-focus-visible/answer:raised-fill-apricot-shown/30' },
      yes      : false
    }
  ]
})

/**
 * The stroke a box's icon takes, faint where the route never reaches the box,
 * the sea's for work at the ERDDAP, and otherwise the color of the answer that
 * led into it.
 */
const INKED = {
  erddap : 'stroke-seacaller-shown',
  no     : 'stroke-apricot-shown',
  off    : 'raised-stroke-ink/24',
  plain  : 'raised-stroke-ink/72',
  yes    : 'stroke-link'
} as const

/**
 * One answer down the right end of a question, which the reader takes where
 * the question stands on the route and a reader may answer it, and whose title
 * names the step it leads to.
 */
function capped(seat: Seat, cap: Cap, reading: Reading): VNode {
  const answer = reading.route.value.answer(seat.key)
  const on     = answer !== undefined
  const taken  = on && answer === cap.yes
  const takes  = on && !taken && askable(seat.step)
  const word   = cap.yes ? 'Yes' : 'No'
  const asked  = `“${steps.spoken(seat.step)}”`
  const said   = taken
    ? `${word} is the answer this route takes to ${asked}.`
    : takes
      ? `Answer ${word.toLowerCase()} to ${asked} instead.`
      : on ? `${word} follows from the answers above.` : `The route never reaches ${asked}.`
  const state: Answered = taken ? 'taken' : takes ? 'takes' : on ? 'fixed' : 'rest'
  const parts = PARTS({ answered: state, yes: cap.yes })
  return (
    <g
      aria-label={takes ? said : undefined}
      class={takes ? 'group/answer cursor-pointer outline-none' : 'group/answer'}
      data-answer={cap.yes ? 'yes' : 'no'}
      data-answered={state}
      data-takes={takes ? '1' : undefined}
      role={takes ? 'button' : undefined}
      tabindex={takes ? 0 : undefined}
    >
      <title>{said}</title>
      <path class={parts.replied()} d={cap.d} />
      <text class={parts.word()} text-anchor='middle' x={fmt(cap.x)} y={fmt(cap.y)}>{cap.word}</text>
    </g>
  )
}

/**
 * One step's box on its seat, filled and bordered in the color of the answer
 * that led the route into it, dashed where the route never reaches it, and
 * faded ahead of the dot.
 */
export function seated(seat: Seat, reading: Reading): VNode {
  const { box } = PLAN.lanes
  const step    = steps.STEPS[seat.step]
  const index   = reading.route.value.seats.indexOf(seat.key)
  const reached = reading.run.reached.value
  const tone    = reading.route.value.tone(seat.key)
  const current = index >= 0 && index === reached
  const touched = reading.lit.value?.seats.has(seat.key) ?? false
  const toned   = tone === 'yes' || tone === 'no'
  const parts   = PARTS({
    ahead : index > reached,
    asks  : step.kind === 'ask',
    boxed : toned ? 'toned' : current ? 'current' : 'plain',
    dim   : Boolean(reading.lit.value) && !touched,
    tone
  })
  const shape = { height: box.tall * 2, rx: seat.round, width: seat.half * 2, x: -seat.half, y: -box.tall }
  return (
    <g
      class={parts.seat()}
      data-ahead={flag(index > reached)}
      data-current={flag(current)}
      data-in={flag(touched)}
      data-kind={step.kind}
      data-seat={seat.key}
      key={seat.key}
      transform={`translate(${xy([seat.x, seat.y])})`}
    >
      <g class={parts.part()} data-tone={tone}>
        <rect class={parts.fill()} {...shape} />
        <path
          class={[parts.icon(), INKED[tone !== 'off' && step.where === 'erddap' ? 'erddap' : tone]]}
          d={ICONED[step.icon]}
          stroke-linecap='round'
          stroke-linejoin='round'
          transform={seat.icon}
        />
        {step.icon === 'server' ? <path class={parts.lights()} d={LIGHTS} stroke-linecap='round' transform={seat.icon} /> : null}
        {worded(seat, parts.words(), parts.code())}
        {seat.asks ? seat.caps.map(cap => capped(seat, cap, reading)) : null}
        {seat.asks ? <path class={parts.parting()} d={seat.parting} /> : null}
        <rect class={parts.box()} stroke={toned ? `url(#tm-lanes-edge-${tone})` : undefined} {...shape} />
      </g>
    </g>
  )
}

/**
 * The words a step's box reads, a line to a row, with anything in backticks
 * set as code.
 */
function worded(seat: Seat, words: string, code: string): VNode {
  const [x, y] = seat.words
  return (
    <text class={words} x={fmt(x)} y={fmt(y)}>
      {steps.STEPS[seat.step].lines.map((line, index) => (
        <tspan dy={index > 0 ? PLAN.lanes.words.leading : 0} x={fmt(x)}>
          {coded(line).map(piece => <tspan class={piece.code ? code : undefined} data-code={flag(piece.code)}>{piece.text}</tspan>)}
        </tspan>
      ))}
    </text>
  )
}
