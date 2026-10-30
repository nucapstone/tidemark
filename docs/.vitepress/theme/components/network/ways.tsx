import { tv }         from 'tailwind-variants/lite'
import { type VNode } from 'vue'

import * as marks            from '../../../lib/shared/drawing/marks.ts'
import { CADENCE }           from '../../../lib/shared/network/schemas.ts'
import { type Length, tone } from '../../../lib/shared/drawing/paint.ts'
import { spelled }           from '../../shared/readings.tsx'

/**
 * The parts of the survey's wait beside the satellite's repeat, two lanes
 * starting together at the day a gauge is installed, each labeled above itself
 * so the words reflow in the page's column. The survey's lane trails off with
 * no end drawn, and one repeat stands measured between the first two passes as
 * a solid dimension line with a head at each end, while a phone keeps the
 * first few passes alone.
 */
const CADENCE_PARTS = tv({
  slots: {
    base      : 'grid grid-cols-1 gap-18',
    caps      : 'tm-caps text-quiet',
    gauge     : '*:block *:h-24 *:w-22',
    installed : 'tm-caps m-0 flex items-center gap-8 text-quiet',
    label     : 'm-0 flex flex-col gap-2 leading-1.4 text-ink',
    lane      : 'relative flex min-h-40 items-center border-l border-l-deep',
    passes    : 'pb-34',
    said      : 'absolute -bottom-42 left-1/2 -translate-x-1/2 font-text text-15/1 whitespace-nowrap text-apricot-text italic',
    says      : 'font-text text-15/1.4 text-quiet italic',
    wait      : 'h-0 flex-1 border-x-0 border-t-2 border-b-0 border-dotted border-t-muted-shown fade-trail',

    gap  : 'relative flex-1 self-stretch',
    pass : 'inline-flex flex-none *:block',

    dim: [
      'absolute -inset-x-15 -bottom-18 border-t border-t-apricot-shown',
      'before:absolute before:-top-4 before:left-0 before:border-y-3.5 before:border-r-8',
      'before:border-y-transparent before:border-r-apricot-shown',
      'after:absolute after:-top-4 after:right-0 after:border-y-3.5 after:border-l-8',
      'after:border-y-transparent after:border-l-apricot-shown'
    ]
  },

  variants: {
    late: { true: { gap: 'max-40:hidden', pass: 'max-40:hidden' } }
  }
})
/**
 * The parts of the sum and the three lengths it adds, the sum in the display
 * face with each letter in KaTeX's math italic at the size KaTeX sets one and
 * each operator in KaTeX's upright face, lifted from the letters' baseline to
 * their middle, over a column for each length, three abreast where the window
 * has room for them.
 */
const IDENTITY_PARTS = tv({
  slots: {
    base   : 'flex flex-col items-center gap-22.4',
    letter : 'text-19.2',
    op     : 'relative -top-em-0.1 text-em-0.66 text-quiet',
    said   : 'max-w-736 text-center text-pretty text-quiet',
    says   : 'text-14.72 text-balance text-quiet',
    sum    : 'flex items-baseline justify-center gap-em-0.32 font-title text-sum',
    term   : 'flex flex-col gap-3.2',
    terms  : 'grid w-full grid-cols-1 gap-14.4 text-center 40:grid-cols-3 40:gap-x-25.6 40:gap-y-4.8',
    times  : 'text-formula',
    who    : 'tm-caps mt-auto text-quiet'
  }
})()
/**
 * What every drawing a page opens a section on takes, the room below it before
 * the page's own words.
 */
export const OPENING = 'mb-40'
/**
 * How often the satellite comes back over the same stretch of coast, which the
 * two ways and the cadence under the survey both name.
 */
const REPEAT = '21 days'
/**
 * The faces the sum sets its letters and its operators in, KaTeX's own, which
 * no theme value holds.
 */
const SUM_FACES = { letter: { fontFamily: 'var(--tm-font-math)' }, op: { fontFamily: 'KaTeX_Main' } }
/**
 * The three lengths the comparison rests on, and which instrument supplies each
 * one.
 */
const TERMS = [
  { letter: 'z', says: 'The elevation of the sensor',    who: 'a survey fixes' },
  { letter: 'h', says: 'The height of the water',        who: 'the satellite reads' },
  { letter: 'd', says: 'The distance down to the water', who: 'the gauge reads' }
] as const
/**
 * The parts of the two ways to establish an elevation, the question in the
 * display face over the two ways side by side where the window has room for
 * them, each under a rule in its own hue naming in small capitals when it
 * holds and then itself in the display face over what it takes.
 */
const WAYS_PARTS = tv({
  slots: {
    ask   : 'mx-auto mt-0 mb-28.8 max-w-ask-words text-center font-title text-ask/1.1 text-balance',
    says  : 'm-0 text-14.72 text-pretty text-quiet',
    title : 'font-title text-19.2',
    way   : 'flex flex-col gap-4.8 border-t-2 pt-12.8',
    ways  : 'grid grid-cols-1 gap-22.4 40:grid-cols-2',
    when  : 'tm-caps text-quiet'
  },

  variants: {
    side: {
      asks : { way: 'border-t-apricot-shown' },
      now  : { way: 'border-t-seacaller-shown' }
    }
  }
})
/**
 * The two ways to establish an elevation, the crew a gauge waits on today and
 * the satellite this project asks about, each under the side its rule's hue
 * marks.
 */
const WAYS = [
  {
    says  : 'A new gauge reads the water from its first hour, yet none of its readings reach a forecast '
          + 'until a crew surveys the sensor’s elevation with high-precision equipment, one site at a '
          + 'time.',
    side  : 'now',
    title : 'A crew, when one can come',
    when  : 'Today'
  },
  {
    says  : 'SWOT crosses the same coast on a fixed repeat whether anyone schedules it or not, and '
          + 'every pass over a gauge reads the same water from orbit, so enough passes may settle the '
          + 'sensor’s elevation within the five centimeters a survey is designed to hold.',
    side  : 'asks',
    title : `A satellite, every ${REPEAT}`,
    when  : 'This project asks'
  }
] as const

const gap = (late: boolean, measured: boolean): VNode => {
  const parts = CADENCE_PARTS({ late })
  return (
    <span class={parts.gap()}>
      {measured ? [<span class={parts.dim()} />, <span class={parts.said()}>{REPEAT}</span>] : []}
    </span>
  )
}

const lane = (kind: 'passes' | 'survey', name: string, says: string, laid: VNode[]): VNode[] => {
  const parts = CADENCE_PARTS()
  return [
    <p class={parts.label()}><span class={parts.caps()}>{name}</span><span class={parts.says()}>{says}</span></p>,
    <div class={[parts.lane(), { [parts.passes()]: kind === 'passes' }]}>{laid}</div>
  ]
}

const pass = (late: boolean): VNode => <span class={CADENCE_PARTS({ late }).pass()} innerHTML={marks.key('pass')} />

/**
 * The sum in the display face, each letter in the hue its length is drawn in.
 */
const sum = (): VNode => (
  <p aria-label='z equals h plus d' class={IDENTITY_PARTS.sum()} role='img'>
    {term('z')}<span class={IDENTITY_PARTS.op()} style={SUM_FACES.op}>=</span>
    {term('h')}<span class={IDENTITY_PARTS.op()} style={SUM_FACES.op}>+</span>
    {term('d')}
  </p>
)

const term = (letter: Length): VNode => (
  <i class={[tone(letter), IDENTITY_PARTS.times()]} style={SUM_FACES.letter}>{letter}</i>
)

/**
 * The survey's wait beside the satellite's repeat, from the day a gauge is
 * installed. The survey's lane runs on with no end drawn, since nobody can say
 * when a crew comes, and the satellite's lane carries a pass at every repeat,
 * with the length of one repeat measured between the first two. The words are
 * the page's own text, so they reflow at any width, and a phone keeps the
 * first few passes.
 */
export function cadence(): VNode {
  const parts = CADENCE_PARTS()
  const along = Array.from({ length: CADENCE.passes }, (_, index) => {
    const late = index >= CADENCE.kept
    return index === 0 ? [pass(late)] : [gap(late, index === 1), pass(late)]
  })

  return (
    <div
      aria-label={'Two tracks from the day a gauge is installed. The survey track runs open ended until a '
                + `crew can come. The satellite track carries a pass every ${REPEAT}.`}
      class={['tr', OPENING, parts.base()]}
      role='img'
    >
      <p class={parts.installed()}><span class={parts.gauge()} innerHTML={marks.key('gauge')} />Gauge installed</p>
      {lane('survey', 'A survey', 'until a crew can come', [<span class={parts.wait()} />])}
      {lane('passes', 'The satellite', 'on a fixed repeat', along.flat())}
    </div>
  )
}

export function identity(): VNode {
  return (
    <div class={['tr', OPENING, IDENTITY_PARTS.base()]}>
      {sum()}
      <div class={IDENTITY_PARTS.terms()}>
        {TERMS.map(({ letter, says, who }) => (
          <div class={IDENTITY_PARTS.term()}>
            {spelled(letter, IDENTITY_PARTS.letter())}
            <div class={IDENTITY_PARTS.says()}>{says}</div>
            <div class={IDENTITY_PARTS.who()}>{who}</div>
          </div>
        ))}
      </div>
      <p class={IDENTITY_PARTS.said()}>
        Only one of the three has to be surveyed. A gauge reports {spelled('d')} from the day it is installed
        and a satellite pass supplies {spelled('h')}, which leaves {spelled('z')} as the one length this page
        is about.
      </p>
    </div>
  )
}

export function twoWays(): VNode {
  const parts = WAYS_PARTS()
  return (
    <div class={OPENING}>
      <p class={parts.ask()}>Two ways to establish an elevation.</p>
      <div class={parts.ways()}>
        {WAYS.map(way => {
          const sided = WAYS_PARTS({ side: way.side })
          return (
            <div class={sided.way()}>
              <span class={sided.when()}>{way.when}</span>
              <span class={sided.title()}>{way.title}</span>
              <p class={sided.says()}>{way.says}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
