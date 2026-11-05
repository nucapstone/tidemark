import { tv }                from 'tailwind-variants/lite'
import { Transition, type VNode } from 'vue'

import type { Counted, Said } from '../../../../lib/shared/front/cycle/said.ts'

/**
 * The parts of the side, which holds the title over the line told under it in
 * one height whatever they say, above the card. A place's name takes two lines
 * in the title and in the card at every width, so the longest name in the
 * catalog wraps whole rather than losing its end, and the readout holds the
 * title's two lines over the two told under it.
 *
 * The card never moves: every slot keeps its size whatever it holds, a count
 * sits in tabular figures padded to a fixed width, and words that change are
 * cut short rather than pushing a neighbor. Its band runs across its top, the
 * band's lower edge scalloped, and each drawing it sets fills its slot.
 */
const PARTS = tv({
  slots: {
    band     : '-mx-18 my-0 wash-accent/15 px-18 pt-10 pb-14 caps text-ink scallop max-80:tracking-0.05 @max-784:tracking-0.05',
    caps     : 'caps max-80:tracking-0.05 @max-784:tracking-0.05',
    card     : 'grid min-w-0 grid-cols-1 gap-11 overflow-hidden rounded-12 wash-accent/6 px-18 pt-0 pb-16 ringed-accent/18',
    count    : 'grid gap-2 text-quiet',
    cut      : 'block truncate caps max-80:tracking-0.05 @max-784:tracking-0.05',
    drawn    : 'wide-children *:max-w-full *:overflow-visible',
    figures  : 'font-numerals whitespace-pre tabular-nums',
    glyph    : '*:block *:size-28 *:max-w-full *:overflow-visible',
    heading  : 'grid min-w-0 gap-3 pb-5 text-quiet',
    hero     : 'grid h-68 grid-cols-numeral items-end gap-14',
    last     : 'grid h-64 grid-cols-glyph items-start gap-10',
    name     : 'line-clamp-2 h-40 font-text text-15 leading-20 font-400 text-ink',
    numeral  : 'block h-50 font-title text-46 leading-50 font-400 whitespace-nowrap text-ink tabular-nums',
    pair     : 'flex-none whitespace-pre',
    readout  : 'h-88 overflow-hidden',
    side     : 'grid min-w-0 content-start gap-14 max-80:order-3 @max-784:order-3 @max-784:col-span-full',
    slot     : 'mr-8 size-12 flex-none *:block *:size-12 *:max-w-full',
    stack    : 'grid gap-2',
    swapping : 'motion-safe:transition-opacity motion-safe:duration-hover',
    title    : 'line-clamp-2 font-title text-20/1.3 font-400 text-ink',
    told     : 'line-clamp-2 caps text-quiet',
    total    : 'flex h-20 items-baseline justify-between text-quiet',
    way      : 'flex min-w-0 items-center text-ink',
    words    : 'grid min-w-0 gap-2 text-quiet',

    line: [
      'm-0 flex items-center gap-8 overflow-hidden caps leading-20 text-quiet max-80:tracking-0.05 @max-784:tracking-0.05',
      '*:first:block *:first:min-w-0 *:first:flex-auto *:first:truncate'
    ]
  },

  variants: {
    ruled: { false: { line: 'h-20' }, true: { line: 'h-31 border-t edge-accent/18 pt-10' } }
  }
})

/**
 * A count in its slot, its value in heavier figures ahead of the words it is
 * counted against.
 */
const pairOf = ({ of, value }: Counted): VNode => {
  const parts = PARTS()
  return (
    <span class={parts.pair()}>
      <b class={[parts.figures(), 'font-500 text-ink']}>{value}</b>
      <span class={[parts.figures(), 'text-quiet']}>{of}</span>
    </span>
  )
}

/**
 * The card beside the plate, every slot the same size whatever it holds: the
 * band, the pass's number beside the way it flies and its day, the strip of
 * its places and their count, the place last reached beside its rings, the
 * pass named after it, and the cycle's tally over its ticks.
 */
const card = (said: Said): VNode => {
  const { words } = said
  const parts     = PARTS()
  return (
    <div class={parts.card()}>
      <p class={parts.band()}><span class='block truncate'>{words.band}</span></p>
      <div class={parts.hero()}>
        <div class={parts.count()}>
          <span class={parts.cut()}>{words.label}</span>
          <span class={parts.numeral()}>{words.number}</span>
        </div>
        <div class={parts.heading()}>
          <span class={parts.way()}>
            <span class={parts.slot()} innerHTML={said.arrow} />
            <span class={parts.cut()}>{words.way}</span>
          </span>
          <span class={parts.cut()}>{words.day}</span>
        </div>
      </div>
      <div class={parts.drawn()} innerHTML={said.strip} />
      <p class={PARTS({ ruled: false }).line()}><span>{words.reachedAs}</span>{pairOf(words.reached)}</p>
      <div class={parts.last()}>
        <div class={parts.glyph()} innerHTML={said.glyph} />
        <div class={parts.words()}>
          <span class={parts.name()}>{words.last}</span>
          <span class={parts.cut()}>{words.lastAs}</span>
        </div>
      </div>
      <p class={PARTS({ ruled: true }).line()}>
        <span>{words.nextAs}</span>
        <span class={[parts.figures(), 'text-ink']}>{words.next}</span>
      </p>
      <div class={parts.total()}>
        <span class={parts.caps()}>This cycle</span>
        {pairOf(words.tally)}
      </div>
      <div class={parts.drawn()} innerHTML={said.ticks} />
    </div>
  )
}

/**
 * The side of the widget, the title over the line told under it, which trade
 * places through a quick fade as a reader points at a place and lets it go,
 * above the card, and the sentence a screen reader hears of the moment.
 */
export const side = (said: Said): VNode => {
  const parts = PARTS()
  return (
    <div class={parts.side()}>
      <div class={parts.readout()}>
        <Transition
          enterActiveClass={parts.swapping()}
          enterFromClass='opacity-0'
          leaveActiveClass={parts.swapping()}
          leaveToClass='opacity-0'
          mode='out-in'
        >
          <div class={parts.stack()} key={said.words.title}>
            <span class={parts.title()}>{said.words.title}</span>
            <span class={parts.told()}>{said.words.told}</span>
          </div>
        </Transition>
      </div>
      {card(said)}
      <p aria-live='polite' class='visually-hidden'>{said.words.heard}</p>
    </div>
  )
}
