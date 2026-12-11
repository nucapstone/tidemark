import { Card }       from '@tidemark/kit/chrome'
import { PAUSES }     from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import * as found              from '../../../lib/shared/findings/traces.ts'
import { declared }            from '../../../lib/shared/identity/declared.ts'
import type { Hue }            from './marks.tsx'
import { type Dock, useDock }  from './dock.ts'

/**
 * One row of the card a mark of a figure opens, its name beside a length in
 * centimeters, signed where `signed` is set and with its spread where it has
 * one. The row a card is about `leads`, and the offset its closing line reads
 * that row against stands `against` it.
 */
interface Fact {
  readonly name    : string
  readonly value   : number
  readonly role?   : 'against' | 'leads'
  readonly signed? : boolean
  readonly spread? : number
}

/**
 * What the card a mark of a figure opens states: its name, or the day of the
 * pass it stands for, over the words its tag holds, the measures, and the
 * offsets they read against, in the hue of the residual, none where the
 * screen sets the residual aside, and the product and stream whose median
 * anchor offset the card closes on.
 */
interface Stated {
  readonly from     : Pick<found.Trace, 'product' | 'stream'>
  readonly hue      : Hue | null
  readonly measured : readonly Fact[]
  readonly named    : Date | string
  readonly reading  : readonly Fact[]
  readonly tag      : string
}

/**
 * The row every card on the offsets page closes on, the median anchor offset
 * of the product and stream `from` came from.
 */
const anchored = (from: Stated['from']): Fact =>
  ({ name: found.anchorNamed(from), signed: true, value: found.anchorOffsetOf(from) })

/**
 * The parts of the card a mark of a figure opens, laid out as the coast map
 * lays a station's card: its band, its tag on a chip on the card's own
 * surface, its rows on one decimal axis under a hairline parting the
 * measures from the offsets, and the sentence it closes on in the well.
 */
const CARD = tv({
  slots: {
    axis     : 'm-0 grid grid-cols-axis items-baseline gap-y-2.4 px-12.8 py-9.6 text-11.52',
    band     : 'tm-card-band block px-12.8 pt-8 pb-6.4',
    card     : 'tm-card pointer-events-none fixed bottom-16 swell-card',
    chip     : 'inline-block rounded-3 bg-elevated px-6.4 py-1.92 font-numerals text-10.24 tracking-0.06 '
             + 'text-quiet uppercase',
    closing  : 'tm-card-well m-0 px-12.8 py-8.8 text-12.16 text-quiet',
    distance : 'font-600 text-ink tabular-nums',
    figure   : 'm-0 text-end font-numerals tabular-nums',
    rule     : 'col-span-4 my-3.2 border-t border-rule',
    spread   : 'm-0 text-end font-numerals whitespace-nowrap text-quiet tabular-nums',
    tagged   : 'tm-card-band block px-12.8 pb-8.8',
    term     : 'pr-16 caps whitespace-nowrap',
    unit     : 'm-0 pr-8 pl-4 font-numerals'
  }
})()
/**
 * The words' step of each hue the palette gives no `text` step of its own:
 * its shown step on the light ground and a lighter step on the dark, where
 * the shown step falls under the 4.5:1 a word takes on the card's band.
 */
const WORDED: Partial<Record<Hue, string>> = {
  october   : `light-dark(${declared('october-shown')}, ${declared('october-lift')})`,
  seacaller : `light-dark(${declared('seacaller-shown')}, ${declared('seacaller-lift')})`,
  toronto   : `light-dark(${declared('toronto-shown')}, ${declared('toronto-pale')})`
}
/**
 * The parts a pass's day is written in on its card's band, its day's
 * numeral, its month and year, and its weekday, read in UTC as the pass's
 * time is written.
 */
const WRITTEN = {
  day     : new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'UTC' }),
  month   : new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC', year: 'numeric' }),
  weekday : new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' })
}

/**
 * Sets `fact` on the card's decimal axis: its name, then its figure flush
 * right in a column of its own, so every decimal point and every unit
 * stands on one line, its unit, and its spread in the quiet ink, the row
 * the card is about in the residual's hue and the heavier weight.
 */
const axisRow = (fact: Fact): VNode[] => {
  const leads = fact.role === 'leads'
  return [
    <dt class={[CARD.term(), leads ? 'font-600 text-ink' : 'text-quiet']}>{fact.name}</dt>,
    <dd class={[CARD.figure(), leads ? 'font-600 text-hue-text' : 'text-ink']}>
      {figure(fact.value, { signed: fact.signed })}
    </dd>,
    <dd class={[CARD.unit(), leads ? 'text-hue-text' : 'text-quiet']}>cm</dd>,
    <dd class={CARD.spread()}>{fact.spread === undefined ? '' : `±${centimeters(fact.spread)}`}</dd>
  ]
}

/**
 * Sets the card's band: a pass's day as a leaf of a calendar, the day's
 * numeral beside its month and weekday, or a gauge's name, in the display
 * face, the numeral and the name in the words' step of the residual's hue.
 */
const bandOf = (named: Date | string): VNode => typeof named === 'string'
  ? <span class={[CARD.band(), 'font-title text-15.2 text-card-word']}>{named}</span>
  : (
    <span class={[CARD.band(), 'flex items-center gap-10']}>
      <span class='font-title text-32/1 text-card-word tabular-nums'>{WRITTEN.day.format(named)}</span>
      <span class='grid gap-2'>
        <span class='font-title text-15.2/1.25'>{WRITTEN.month.format(named)}</span>
        <span class='caps text-11 text-quiet'>{WRITTEN.weekday.format(named)}</span>
      </span>
    </span>
  )

/**
 * Sets the sentence the card closes on, how far SWOT reads above or below
 * the gauge and how far that sits above or below the offset it reads
 * against, each distance taken from the figures the list shows.
 */
const closingOf = (lead: Fact, against: Fact): VNode => {
  const gap = tenths(lead.value) - tenths(against.value)
  const far = (value: number): VNode => <span class={CARD.distance()}>{centimeters(Math.abs(value))}</span>
  return (
    <p class={CARD.closing()}>
      SWOT reads {far(lead.value)} {side(lead.value)} the gauge here, {far(gap)} {side(gap)} the{' '}
      {against.name.toLowerCase()}.
    </p>
  )
}

/**
 * The custom properties the card takes its hue from, the residual's hue on
 * its band, the hue its leading row takes, and the words' step its band's
 * words take where the palette holds one, the ink elsewhere, or the quiet
 * ink on the band and the leading row where the residual has no hue.
 */
const huedCard = (hue: Hue | null): Record<string, string> => hue
  ? {
    '--tm-card-hue'  : declared(`${hue}-shown`),
    '--tm-card-word' : `var(--tm-${hue}-text, ${declared('ink')})`,
    '--tm-hue-text'  : WORDED[hue] ?? declared(`${hue}-text`)
  }
  : {
    '--tm-card-hue'  : declared('quiet'),
    '--tm-card-word' : declared('ink'),
    '--tm-hue-text'  : declared('quiet')
  }

/**
 * The side of the gauge or the offset a signed distance `value` falls on.
 */
const side = (value: number): string => value >= 0 ? 'above' : 'below'

/**
 * Rounds `value` half away from zero to the tenth the list shows, so a
 * difference the closing line states matches the two figures it reads.
 */
const tenths = (value: number): number => Math.sign(value) * Math.round(Math.abs(value) * 10) / 10

/**
 * The card a mark of a figure on the offsets page opens, which holds the pass
 * or the gauge's trace it shows until it has rested a swell's pause after the
 * pointer leaves the mark, and stands where `dock` seats it.
 */
export class Facts extends Card<found.Trace> {
  readonly #dock: Dock

  constructor(dock: Dock = useDock()) {
    super(PAUSES.swell)
    this.#dock = dock
    this.marking()
  }

  /**
   * Draws the card, which rises out of the filter's key as a swell and stands
   * around it, one layer under it: its band, its tag on a chip, its measures
   * over a hairline above the offsets they read against, the median anchor
   * offset last, and the sentence it closes on, each part rising a lag after
   * the part below it.
   */
  draw(stated: Stated): VNode {
    const lead    = stated.measured.find(fact => fact.role === 'leads')!
    const against = stated.reading.find(fact => fact.role === 'against')!
    const parts   = [
      bandOf(stated.named),
      <span class={CARD.tagged()}><span class={CARD.chip()}>{stated.tag}</span></span>,
      <dl class={CARD.axis()}>
        {stated.measured.flatMap(axisRow)}
        <span aria-hidden='true' class={CARD.rule()} />
        {[...stated.reading, anchored(stated.from)].flatMap(axisRow)}
      </dl>,
      closingOf(lead, against)
    ]
    return (
      <div class={CARD.card()} id={this.id} role='tooltip'
        style={{ ...this.#dock.card.value, ...huedCard(stated.hue) }}>
        {parts.map((part, index) => (
          <div class='swell-part' style={{ '--tm-swell-step': parts.length - 1 - index }}>{part}</div>
        ))}
      </div>
    )
  }
}
