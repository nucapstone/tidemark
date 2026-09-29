import { type VNode, h, withDirectives } from 'vue'

import * as blanks    from '../../../lib/shared/command/blanks.ts'
import * as commands  from '../../../lib/shared/command/commands.ts'
import { swatch }     from '../../../lib/shared/palette.ts'
import * as sentences from '../../../lib/shared/command/sentences.ts'
import { vFit }       from '../../controls/fitting.ts'
import { ERRANDS, NAMED, type Panel } from './panel.ts'

type Labels = Readonly<Record<string, string>>

/**
 * One blank of the live sentence, a button naming the value its option holds,
 * or a field a reader types a number into.
 */
function blank(panel: Panel, option: commands.Option, labels: Labels = {}): VNode {
  const value  = commands.valueOf(panel.chosen.value, option)
  const kind   = blanks.kindOf(option)
  const shared = {
    'aria-controls' : `${panel.id}-folder`,
    'aria-expanded' : String(panel.opened.value === option.name),
    'class'         : ['tm-command-blank', `tm-command-${kind}`],
    'data-option'   : option.name
  }
  if (kind !== 'number') {
    return h('button', {
      ...shared,
      'aria-haspopup' : kind === 'date' ? 'dialog' : 'listbox',
      'onClick'       : () => panel.open(option.name),
      'type'          : 'button'
    }, [
      ...inline(blanks.labelOf(option, value, labels)),
      h('span', { 'aria-hidden': 'true', 'class': 'tm-command-caret' })
    ])
  }
  const typed = panel.typing.value && panel.opened.value === option.name
  return h('input', {
    ...shared,
    'aria-label' : option.name,
    'inputmode'  : 'numeric',
    'onBlur'     : () => {
      panel.typing.value = false
    },
    'onFocus'    : () => {
      panel.typing.value = true
      panel.opened.value = option.name
    },
    'onInput'    : (event: Event) =>
      panel.set(option, (event.target as HTMLInputElement).value.replaceAll(/\D/gu, '')),
    'onKeydown'  : (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown') return
      event.preventDefault()
      panel.root.value?.querySelector<HTMLElement>('.tm-command-picker-row[aria-selected="true"]')?.focus()
    },
    'type'       : 'text',
    'value'      : typed ? String(value) : blanks.labelOf(option, value)
  })
}

/**
 * A line of text whose backticks mark code, as a docstring writes it, set as
 * text beside a code element for each marked span.
 */
const inline = (text: string): (VNode | string)[] =>
  text.split('`').map((part, index) => index % 2 === 1 ? h('code', {}, part) : part)

/**
 * Joins words the way a sentence lists them, with `and` or `or` before the last.
 */
const listing = (words: readonly string[], type: 'conjunction' | 'disjunction'): string =>
  new Intl.ListFormat('en-US', { type }).format(words)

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
  if (typeof part === 'string') return inline(part)
  if ('lead' in part) return [h('span', { class: 'tm-command-lead' }, inline(part.lead))]
  const option = subcommand.options.find(one => one.name === ('blank' in part ? part.blank : part.flag))!
  if ('blank' in part) {
    return live
      ? [blank(panel, option, part.labels)]
      : [h('span', { class: 'tm-command-blank' }, blanks.widestOf(option, part.labels))]
  }
  const on    = live && commands.valueOf(panel.chosen.value, option) === true
  const words = live
    ? on ? part.on : part.off
    : [part.on, part.off].toSorted((one, two) => two.length - one.length)[0]!
  if (!part.turns) return inline(words)
  return [h(live ? 'button' : 'span', {
    'aria-pressed' : live ? String(on) : undefined,
    'class'        : 'tm-command-blank tm-command-turn',
    'onClick'      : live ? () => panel.set(option, !on) : undefined,
    'type'         : live ? 'button' : undefined
  }, [words, h('span', { 'aria-hidden': 'true', 'class': 'tm-command-swap' })])]
}

const pip = (): VNode => h('span', { 'aria-hidden': 'true', 'class': 'tm-command-pip' })

/**
 * A word of the line, carrying the option it belongs to, so the ribbon finds it
 * and a pick highlights it.
 */
const token = (word: string, name: string | null, kind: string | null): VNode =>
  h('span', {
    'class'       : ['tm-command-token', kind && `tm-command-${kind}`],
    'data-option' : name ?? undefined
  }, word)

/**
 * The words one option adds to the line, as `line` sets them out.
 */
function wordsOf(panel: Panel, option: commands.Option): (VNode | string)[] {
  const peek  = panel.peeked.value
  const real  = commands.wordsOf(option, commands.valueOf(panel.chosen.value, option))
  const words = peek?.name === option.name ? commands.wordsOf(option, peek.value) : real
  const on    = panel.opened.value === option.name
  if (words.length === 0 && on) {
    return [h('span', { class: 'vp-copy-ignore' },
      blanks.ghostOf(option).flatMap(word => [' ', token(word, option.name, 'ghost')]))]
  }
  const kept = (word: string, index: number): boolean =>
    option.positional ? real.includes(word) : real[index] === word
  return words.flatMap((word, index) => kept(word, index)
    ? [' ', token(word, option.name, on ? 'on' : null)]
    : [h('span', { class: 'vp-copy-ignore' }, [' ', token(word, option.name, 'peek')])])
}

/**
 * The hue a subcommand is painted in, its tab's where it has one and the errands'
 * otherwise.
 */
export const hueOf = (name: string): string =>
  swatch(sentences.TABS.find(tab => tab.subcommand === name)?.hue ?? sentences.ANYTIME_HUE)

/**
 * The words of the line, the runner and the subcommand, then each option's
 * words, with a previewed value dashed and a resting option's words faint while
 * its list is open, both left out of what the copy button copies.
 */
export function line(panel: Panel): (VNode | string)[] {
  const peek    = panel.peeked.value
  const current = panel.current.value
  const runner  = token(commands.RUNNER, null, 'runner')
  if (peek?.name === ERRANDS && peek.value !== current.name) {
    return [runner, ' ', h('span', { class: 'vp-copy-ignore' }, [
      h('span', {
        'class'       : 'tm-command-token tm-command-peek',
        'data-option' : ERRANDS
      }, [pip(), String(peek.value)])
    ])]
  }
  const parts: (VNode | string)[] = [runner, ' ', h('span', {
    'class'       : ['tm-command-token', { 'tm-command-on': panel.opened.value === ERRANDS }],
    'data-option' : ERRANDS
  }, [pip(), current.name])]
  for (const option of commands.ordered(current.options)) parts.push(...wordsOf(panel, option))
  return parts
}

/**
 * The tabs from a fresh clone to a computed run, and the menu
 * of the subcommands a reader runs at any time.
 */
export function tabs(panel: Panel): VNode {
  const current = panel.current.value.name
  const errand  = !sentences.TABS.some(tab => tab.subcommand === current)
  return h('nav', { 'aria-label': 'Subcommands', 'class': 'tm-command-tabs' }, [
    ...sentences.TABS.map(tab => h('button', {
      'aria-pressed' : String(tab.subcommand === current),
      'class'        : 'tm-command-tab',
      'onClick'      : () => panel.switched(NAMED.get(tab.subcommand)!),
      'style'        : { '--tm-command-tab': swatch(tab.hue) },
      'type'         : 'button'
    }, [pip(), tab.subcommand.replace(/^tidemark /u, '')])),
    h('button', {
      'aria-controls' : `${panel.id}-folder`,
      'aria-expanded' : String(panel.opened.value === ERRANDS),
      'aria-haspopup' : 'listbox',
      'aria-pressed'  : String(errand),
      'class'         : 'tm-command-tab tm-command-errands',
      'data-option'   : ERRANDS,
      'onClick'       : () => panel.open(ERRANDS),
      'style'         : { '--tm-command-tab': swatch(sentences.ANYTIME_HUE) },
      'type'          : 'button'
    }, [pip(), errand ? current.replace(/^tidemark /u, '') : 'any time', h('span', {
      'aria-hidden' : 'true',
      'class'       : 'tm-command-caret'
    })])
  ])
}

/**
 * A subcommand's sentence, keyed by its name for the stack the panel lays every
 * sentence in, whose blanks and flags a reader sets where it is `live` and
 * which reads as plain words otherwise.
 */
export const sentence = (panel: Panel, subcommand: commands.Subcommand, live: boolean): VNode => h('p', {
  class : 'tm-command-says',
  key   : subcommand.name
}, sentences.SENTENCES[subcommand.name]!.flatMap(part => piece(panel, subcommand, part, live)))

/**
 * The task row inside the block, which offers the task's own line to copy where
 * it runs exactly what the reader has set, and otherwise says what keeps it
 * from doing so beside the step that sets it back. Where no task runs the
 * subcommand, the row stays empty and keeps its room.
 */
export function task(panel: Panel): VNode {
  const current = panel.current.value
  const state   = commands.taskState(current, panel.chosen.value)
  if (state.kind === 'none') return h('div', { class: 'tm-command-task tm-command-untasked' })
  const label = h('span', { class: 'tm-caps tm-command-task-label' }, 'task')
  if (state.kind === 'same') {
    return h('div', { class: 'tm-command-task' }, [
      label, h('code', { class: 'tm-command-task-line' }, state.line),
      h('button', {
        class   : 'tm-caps tm-command-copy',
        onClick : () => panel.clipboard.copy(state.line),
        type    : 'button'
      }, panel.clipboard.copied.value ? 'copied' : 'copy')
    ])
  }
  const run   = `\`mise run ${state.task}\``
  const named = state.options.map(option => `\`${option.name}\``)
  const forms = state.kind === 'fixed'
    ? [
      `${run} sets ${listing(state.options.map(option =>
        `\`${[option.name, current.task!.sets[option.name]].filter(Boolean).join(' ')}\``), 'conjunction')}`,
      `${run} sets ${listing(named, 'conjunction')}`, run
    ]
    : [`${run} runs it without ${listing(named, 'disjunction')}`, run]
  return h('div', { class: 'tm-command-task' }, [
    label,
    withDirectives(h('span', { class: 'tm-command-task-note' }), [[vFit, { last: true, readings: forms }]]),
    h('button', {
      class   : 'tm-caps tm-command-use',
      onClick : () => {
        panel.chosen.value = commands.toTask(current, panel.chosen.value)
      },
      type    : 'button'
    }, state.kind === 'fixed' ? 'use it' : 'drop it')
  ])
}
