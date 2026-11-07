import { tv } from 'tailwind-variants/lite'
import { type PropType, Transition, type VNode, defineComponent } from 'vue'

import { of }                 from '../../../../lib/shared/drawing/paint.ts'
import { Backdrop }           from '../../../../lib/shared/front/cycle/backdrop.ts'
import type { Stripped }      from '../../../../lib/shared/front/cycle/marks.ts'
import type { Counted, Said } from '../../../../lib/shared/front/cycle/said.ts'

/**
 * The parts of the side, which holds the title over the line told under it in
 * one height whatever they say, above the card. A place's name takes two lines
 * in the title at every width and three in the card, so the longest name in the
 * catalog wraps whole rather than losing its end, and the readout holds the
 * title's two lines over the two told under it.
 *
 * The card never moves: every row keeps its height whatever it holds, the
 * pass's number stands in a column of one width, a count sits in tabular
 * figures padded to a fixed width, and words that change are cut short rather
 * than pushing a neighbor. Its sea lies beneath every row, each pass's light
 * over it, and nothing but the words stands above the light.
 */
const PARTS = tv({
  slots: {
    caps     : 'caps max-80:tracking-0.05 @max-784:tracking-0.05',
    card     : 'relative isolate grid min-w-0 grid-cols-1 gap-10 overflow-hidden rounded-12 px-18 pt-14 pb-16 text-quiet ringed-toronto-shown/30',
    cut      : 'block truncate caps max-80:tracking-0.05 @max-784:tracking-0.05',
    drawn    : 'wide-children *:overflow-visible',
    figures  : 'font-numerals whitespace-pre tabular-nums',
    glyph    : '*:block *:size-28 *:max-w-full *:overflow-visible',
    head     : 'm-0 flex h-22 min-w-0 items-center justify-between gap-12 overflow-hidden text-ink',
    hero     : 'grid h-72 grid-cols-numeral items-end gap-10',
    last     : 'grid h-78 grid-cols-glyph items-start gap-8',
    name     : 'line-clamp-3 h-54 font-text text-14 leading-18 font-400 text-ink',
    numeral  : 'block h-50 font-title text-46 leading-50 font-400 whitespace-nowrap text-ink tabular-nums',
    pair     : 'flex-none whitespace-pre',
    readout  : 'h-88 overflow-hidden',
    side     : 'relative z-2 grid min-w-0 content-start gap-14 max-80:order-3 @max-784:order-3 @max-784:col-span-full',
    slot     : 'mr-8 size-12 flex-none *:block *:size-12 *:max-w-full',
    stack    : 'grid gap-2',
    strip    : 'h-30',
    swapping : 'motion-safe:transition-opacity motion-safe:duration-hover',
    ticks    : 'h-22',
    title    : 'line-clamp-2 font-title text-20/1.3 font-400 text-ink',
    told     : 'line-clamp-2 caps text-quiet',
    total    : 'flex h-20 items-center justify-between gap-8',
    under    : 'pointer-events-none absolute inset-0 -z-1 *:block *:size-full',
    way      : 'mb-8 flex min-w-0 items-center text-ink',
    words    : 'grid min-w-0 gap-2',

    line: [
      'm-0 flex items-center gap-8 overflow-hidden caps leading-20 max-80:tracking-0.05 @max-784:tracking-0.05',
      '*:first:block *:first:min-w-0 *:first:flex-auto *:first:truncate'
    ]
  },

  variants: {
    ruled: { false: { line: 'h-20' }, true: { line: 'h-31 border-t edge-toronto-shown/30 pt-10' } }
  }
})

/**
 * A count in its slot, its value in heavier figures ahead of the words it is
 * counted against.
 */
const pairOf = ({ of: counted, value }: Counted): VNode => {
  const parts = PARTS()
  return (
    <span class={parts.pair()}>
      <b class={[parts.figures(), 'font-500 text-ink']}>{value}</b>
      <span class={[parts.figures(), 'text-quiet']}>{counted}</span>
    </span>
  )
}

/**
 * The card's sea and each pass's light beneath its words, what stands still of
 * them set once and each pass's group kept from frame to frame.
 */
const Under = defineComponent({
  name: 'CardUnder',

  props: {
    backdrop : { required: true, type: Object as PropType<Backdrop> },
    id       : { required: true, type: String }
  },

  setup(props) {
    const { box, defined, halves, sea } = Backdrop.standing(props.id)
    return (): VNode => (
      <div class={PARTS().under()}>
        <svg aria-hidden='true' height='100%' width='100%'>
          <g innerHTML={sea} />
          <svg {...box}>
            <g class={of('cycle-swath')}>
              <defs innerHTML={defined} />
              {props.backdrop.shone().map(shone => <g {...shone} innerHTML={halves} />)}
            </g>
          </svg>
        </svg>
      </div>
    )
  }
})

/**
 * The strip of the card's places, each mark kept from frame to frame.
 */
const stripOf = ({ dots, feather, height, rail, reach }: Stripped): VNode => (
  <svg aria-hidden='true' height={height} width='100%'>
    <defs innerHTML={feather} />
    {rail && <line {...rail} />}
    {reach && <line {...reach} />}
    {dots.map(dot => <circle {...dot} />)}
  </svg>
)

/**
 * The card beside the plate, every row the same height whatever it holds, over
 * its sea and the light of each pass the plate lights, inside the ids under
 * `id`: the band beside the pass's day, the pass's number beside the way it
 * flies, the strip of its places and their count, the place last reached
 * beside its rings, the pass named after it, and the cycle's tally over its
 * ticks.
 */
const card = (said: Said, id: string): VNode => {
  const { words } = said
  const parts     = PARTS()
  const ticked    = said.ticked
  return (
    <div class={parts.card()}>
      <Under backdrop={words.backdrop} id={`${id}-light`} />
      <p class={parts.head()}>
        <span class={parts.cut()}>{words.band}</span>
        <span class={[parts.cut(), 'flex-none text-quiet']}>{words.day}</span>
      </p>
      <div class={parts.hero()}>
        <div class={parts.words()}>
          <span class={parts.cut()}>{words.label}</span>
          <span class={parts.numeral()}>{words.number}</span>
        </div>
        <span class={parts.way()}>
          <span class={parts.slot()} innerHTML={said.arrow} />
          <span class={parts.cut()}>{words.way}</span>
        </span>
      </div>
      <div class={[parts.drawn(), parts.strip()]}>{stripOf(said.stripped(`${id}-reach`))}</div>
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
      <div class={[parts.drawn(), parts.ticks()]}>
        <svg aria-hidden='true' height={ticked.height} width='100%'>
          {ticked.marks.map(mark => <line {...mark} />)}
        </svg>
      </div>
    </div>
  )
}

/**
 * The side of the widget, the title over the line told under it, which trade
 * places through a quick fade as a reader points at a place and lets it go,
 * above the card inside the ids under `id`, and the sentence a screen reader
 * hears of the moment.
 */
export const side = (said: Said, id: string): VNode => {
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
      {card(said, id)}
      <p aria-live='polite' class='visually-hidden'>{said.words.heard}</p>
    </div>
  )
}
