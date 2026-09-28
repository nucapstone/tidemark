import * as calendar  from './calendar.ts'
import type * as commands from './commands.ts'
import { listed }     from './readings.ts'
import * as sentences from './sentences.ts'

/**
 * Which picker an option's blank opens, a calendar for a date, a menu of values
 * for a number with presets or for a closed set, and a list of words for an
 * argument read by position.
 */
export type Kind = 'choice' | 'date' | 'number' | 'words'

const SPACED = /\s+/u

/**
 * The longest of `texts`, or nothing where there are none.
 */
const longest = (texts: readonly string[]): string =>
  texts.reduce((one, two) => two.length > one.length ? two : one, '')

/**
 * The words the line shows faintly for an option that rests out of it while its
 * list is open, so a reader sees where their pick will land.
 */
export const ghostOf = (option: commands.Option): string[] =>
  option.positional ? [`<${option.name.toLowerCase()}>`] : [option.name, option.default ?? '']

/**
 * Which picker the blank for `option` opens, per `Kind`.
 */
export function kindOf(option: commands.Option): Kind {
  if (option.positional) return 'words'
  if (option.accepts.startsWith('A date')) return 'date'
  return option.name in sentences.PRESETS ? 'number' : 'choice'
}

/**
 * What the blank for `option` reads while it holds `value`, where `labels`
 * spells a value as the sentence reads it wherever the line spells it
 * otherwise, and a list names its one word by the name a reader knows it by.
 */
export function labelOf(
  option : commands.Option,
  value  : commands.Setting,
  labels : Readonly<Record<string, string>> = {}
): string {
  const text = String(value)
  switch (kindOf(option)) {
    case 'date'   : return text ? calendar.said(text) : 'a day'
    case 'number' : return text ? Number(text).toLocaleString('en-US') : ''
    case 'choice' : return labels[text] ?? text
    case 'words'  : {
      const list  = sentences.LISTS[option.name]!
      const named = namedIn(value)
      if (named.length === 0) return list.empty
      if (named.length > 1) return `${named.length} ${list.nouns}`
      return listed(option.name).find(reading => reading.value === named[0])?.names.at(-1) ?? text
    }
  }
}

/**
 * The words a list holds, in the order a reader named them.
 */
export const namedIn = (value: commands.Setting): string[] => String(value).split(SPACED).filter(Boolean)

/**
 * The widest the blank for `option` can read, which the unseen copy of its
 * sentence sets, so the panel keeps one height whatever a reader picks.
 */
export function widestOf(option: commands.Option, labels: Readonly<Record<string, string>> = {}): string {
  switch (kindOf(option)) {
    case 'date'   : return calendar.said('2026-09-30')
    case 'number' : return longest(
      sentences.PRESETS[option.name]!.values.map(value => value.toLocaleString('en-US'))
    )
    case 'choice' : return longest(option.choices.map(value => labels[value] ?? value))
    case 'words'  : {
      const list = sentences.LISTS[option.name]!
      return longest([
        list.empty,
        `12 ${list.nouns}`,
        ...listed(option.name).map(reading => reading.names.at(-1)!)
      ])
    }
  }
}
