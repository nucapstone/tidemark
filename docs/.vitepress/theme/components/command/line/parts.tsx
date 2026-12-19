import { inline }     from '@tidemark/kit/chrome'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import * as blanks                    from '../../../../lib/shared/command/blanks.ts'
import * as commands                  from '../../../../lib/shared/command/commands.ts'
import { swatch }                     from '../../../../lib/shared/identity/palette.ts'
import * as sentences                 from '../../../../lib/shared/command/sentences.ts'
import { ERRANDS, type Panel }    from './panel.ts'

type Labels    = Readonly<Record<string, string>>
type TokenKind = 'ghost' | 'on' | 'peek'

/**
 * The sentence's parts and the tabs over it, each tint mixed from the hue the
 * panel hands its parts. A blank sits eight pixels into its 43-pixel line,
 * which puts its words on the sentence's own baseline, and takes the folder's
 * pocket while it holds the folder open. A word of the line takes the hue's
 * wash where its option's list is open, the quiet italic of a word it would
 * take, or a dashed outline where it previews a value.
 */
const PARTS = tv({
  slots: {
    code : 'leading-1',
    lead : 'text-hue-ink',
    tabs : 'flex flex-wrap gap-x-17.6 gap-y-2.4 border-b border-b-rule pb-6.4',

    blank: [
      'mx-em-0.04 mt-8 mb-0 inline-block h-27 rounded-3 border-0 px-em-0.24 py-1 text-center align-top leading-25',
      'whitespace-nowrap text-ink focus-visible:shadow-tread focus-visible:outline-none motion-safe:transition-colors'
    ],
    caret: [
      'after:ml-em-0.28 after:inline-block after:align-em-0.2 after:text-em-0.6 after:text-hue-ink',
      'after:content-caret in-aria-expanded:after:rotate-180',
      'motion-safe:after:transition-transform motion-safe:after:duration-move'
    ],
    pip   : 'inline-block flex-none rounded-pill bg-hue align-middle',
    says  : 'relative z-2 m-0 text-18.56 leading-43 text-pretty text-quiet',
    swap  : 'after:ml-em-0.3 after:align-em-0.2 after:text-em-0.62 after:text-hue-ink after:content-swap',
    token : 'inline-block rounded-3 indent-0 whitespace-nowrap motion-safe:transition-colors',

    tab: [
      'inline-flex items-baseline border-b-2 border-b-transparent py-2.4 font-numerals text-13/1.6 text-quiet',
      'hover:text-ink focus-visible:focus-ring aria-pressed:border-b-hue aria-pressed:text-ink',
      'aria-selected:border-b-hue aria-selected:text-ink motion-safe:transition-colors'
    ]
  },
  variants: {
    kind: {
      ghost : { token: 'text-quiet italic opacity-70' },
      on    : { token: 'wash-hue/20 text-hue-ink circled-hue/20' },
      peek  : { token: 'text-hue-ink outline-1 outline-offset-1 outlined-hue-ink/55 outline-dashed' }
    },
    number : { true: { blank: 'field-sizing-content tabular-nums' } },
    pocket: {
      false : { blank: 'wash-hue/26 hover:wash-hue/42 focus-visible:wash-hue/42 aria-expanded:wash-hue/42' },
      true  : { blank: 'bg-hue-pocket' }
    },
    token  : { false: { pip: 'mr-em-0.4 size-8' }, true: { pip: 'mr-em-0.5 size-10' } }
  }
})

const SLOTS = PARTS()

/**
 * One blank of the live sentence, a button naming the value its option holds,
 * or a field a reader types a number into.
 */
function blank(panel: Panel, option: commands.Option, labels: Labels = {}): VNode {
  const value  = commands.valueOf(panel.chosen.value, option)
  const kind   = blanks.kindOf(option)
  const opened = panel.opened.value === option.name
  const shared = {
    'aria-controls' : `${panel.id}-folder`,
    'aria-expanded' : opened,
    'class'         : PARTS({ number: kind === 'number', pocket: opened && panel.folded.value }).blank(),
    'data-option'   : option.name
  }
  if (kind !== 'number') {
    return (
      <button {...shared} aria-haspopup='listbox' onClick={() => panel.open(option.name)} type='button'>
        {inline(blanks.labelOf(option, value, labels), SLOTS.code())}
        <span aria-hidden='true' class={SLOTS.caret()} />
      </button>
    )
  }
  const typed = panel.typing.value && opened
  return (
    <input
      {...shared}
      aria-label={option.name}
      inputmode='numeric'
      onBlur={() => {
        panel.typing.value = false
      }}
      onFocus={() => {
        panel.typing.value = true
        panel.opened.value = option.name
      }}
      onInput={(event: Event) => panel.set(option, (event.target as HTMLInputElement).value.replaceAll(/\D/gu, ''))}
      onKeydown={(event: KeyboardEvent) => {
        if (event.key !== 'ArrowDown') return
        event.preventDefault()
        panel.focusOption?.()
      }}
      type='text'
      value={typed ? String(value) : blanks.labelOf(option, value)}
    />
  )
}

/**
 * One piece of a subcommand's sentence, live or as the unseen copy that holds
 * the panel's height, where every blank reads its widest.
 */
function piece(
  panel      : Panel,
  subcommand : commands.Subcommand,
  part       : sentences.Piece,
  live       : boolean
): (VNode | string)[] {
  if (typeof part === 'string') return inline(part, SLOTS.code())
  if ('lead' in part) return [<span class={SLOTS.lead()}>{inline(part.lead, SLOTS.code())}</span>]
  const option = subcommand.options.find(one => one.name === ('blank' in part ? part.blank : part.flag))!
  if ('blank' in part) {
    return live
      ? [blank(panel, option, part.labels)]
      : [<span class={PARTS({ pocket: false }).blank()}>{blanks.widestOf(option, part.labels)}</span>]
  }
  const on    = live && commands.valueOf(panel.chosen.value, option) === true
  const words = live
    ? on ? part.on : part.off
    : [part.on, part.off].toSorted((one, two) => two.length - one.length)[0]!
  if (!part.turns) return inline(words, SLOTS.code())
  const swap = <span aria-hidden='true' class={SLOTS.swap()} />
  return live
    ? [
      <button
        aria-pressed={on}
        class={PARTS({ pocket: false }).blank()}
        onClick={() => panel.set(option, !on)}
        type='button'
      >
        {words}
        {swap}
      </button>
    ]
    : [<span class={PARTS({ pocket: false }).blank()}>{words}{swap}</span>]
}

/**
 * The swatch of a subcommand's hue, ahead of a tab's name or of the
 * subcommand's chip in the line.
 */
const pip = (token: boolean): VNode => <span aria-hidden='true' class={PARTS({ token }).pip()} />

/**
 * Wraps `children` the copy button leaves out, a word only shown while a
 * reader points at or opens something.
 */
const shownOnly = (children: (VNode | string)[]): VNode => <span class='vp-copy-ignore'>{children}</span>

/**
 * A word of the line, or the subcommand's chip, carrying the option it belongs
 * to, so the ribbon finds it and a pick highlights it, and the kind of word it
 * stands as.
 */
const token = (children: string | (VNode | string)[], name: string, kind?: TokenKind): VNode => (
  <span class={PARTS({ kind }).token()} data-option={name} data-token={kind}>{children}</span>
)

/**
 * The words one option adds to the line, as `line` sets them out.
 */
function wordsOf(panel: Panel, option: commands.Option): (VNode | string)[] {
  const peek  = panel.peeked.value
  const real  = commands.wordsOf(option, commands.valueOf(panel.chosen.value, option))
  const words = peek?.name === option.name ? commands.wordsOf(option, peek.value) : real
  const on    = panel.opened.value === option.name
  if (words.length === 0 && on) {
    return [shownOnly(blanks.ghostOf(option).flatMap(word => [' ', token(word, option.name, 'ghost')]))]
  }
  const kept = (word: string, index: number): boolean =>
    option.positional ? real.includes(word) : real[index] === word
  return words.flatMap((word, index) => kept(word, index)
    ? [' ', token(word, option.name, on ? 'on' : undefined)]
    : [shownOnly([' ', token(word, option.name, 'peek')])])
}

/**
 * The hue a subcommand is painted in, its tab's where it has one and the errands'
 * otherwise.
 */
export const hueOf = (name: string): string =>
  swatch(sentences.TABS.find(tab => tab.subcommand === name)?.hue ?? sentences.ANYTIME_HUE)

/**
 * The words of the line, the subcommand and then each option's words, with a
 * previewed value dashed and a resting option's words faint while its list is
 * open, both left out of what the copy button copies.
 */
export function line(panel: Panel): (VNode | string)[] {
  const peek    = panel.peeked.value
  const current = panel.current.value
  if (peek?.name === ERRANDS && peek.value !== current.name) {
    return [shownOnly([token([pip(true), String(peek.value)], ERRANDS, 'peek')])]
  }
  const on = panel.opened.value === ERRANDS
  return [token([pip(true), current.name], ERRANDS, on ? 'on' : undefined),
    ...commands.ordered(current.options).flatMap(option => wordsOf(panel, option))]
}

/**
 * The tabs from a fresh clone to a computed run, and the menu
 * of the subcommands a reader runs at any time, each tab in its own hue.
 */
export function tabs(panel: Panel): VNode {
  const current = panel.current.value.name
  const errand  = !sentences.TABS.some(tab => tab.subcommand === current)
  return (
    <nav aria-label='Subcommands' class={SLOTS.tabs()}>
      <div {...panel.tabs.list} class='contents'>
        {sentences.TABS.map((tab, index) => (
          <button
            {...panel.tabs.trigger(tab.subcommand, { fallback: index === 0 })}
            class={SLOTS.tab()}
            style={{ '--tm-hue': swatch(tab.hue) }}
          >
            {pip(false)}
            {tab.subcommand.replace(/^tidemark /u, '')}
          </button>
        ))}
      </div>
      <button
        aria-controls={`${panel.id}-folder`}
        aria-expanded={panel.opened.value === ERRANDS}
        aria-haspopup='listbox'
        aria-pressed={errand}
        class={SLOTS.tab()}
        data-option={ERRANDS}
        onClick={() => panel.open(ERRANDS)}
        style={{ '--tm-hue': swatch(sentences.ANYTIME_HUE) }}
        type='button'
      >
        {pip(false)}
        {errand ? current.replace(/^tidemark /u, '') : 'any time'}
        <span aria-hidden='true' class={SLOTS.caret()} />
      </button>
    </nav>
  )
}

/**
 * A subcommand's sentence, keyed by its name for the stack the panel lays every
 * sentence in, whose blanks and flags a reader sets where it is `live` and
 * which reads as plain words otherwise.
 */
export const sentence = (panel: Panel, subcommand: commands.Subcommand, live: boolean): VNode => (
  <p class={SLOTS.says()} key={subcommand.name}>
    {sentences.SENTENCES[subcommand.name]!.flatMap(part => piece(panel, subcommand, part, live))}
  </p>
)
