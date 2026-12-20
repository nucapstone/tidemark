import { describe, expect, it } from 'vitest'

import * as blanks    from '../../../../docs/.vitepress/lib/shared/command/blanks.ts'
import * as commands  from '../../../../docs/.vitepress/lib/shared/command/commands.ts'
import { PALETTE }    from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import * as readings  from '../../../../docs/.vitepress/lib/shared/command/readings.ts'
import * as sentences from '../../../../docs/.vitepress/lib/shared/command/sentences.ts'

/**
 * The option each piece of a sentence stands for, where it stands for one.
 */
const optionsOf = (parts: readonly sentences.Piece[]): string[] => parts.flatMap(part => {
  if (typeof part === 'string' || 'lead' in part) return []
  return ['blank' in part ? part.blank : part.flag]
})

/**
 * Every piece of every sentence, beside the subcommand whose sentence holds it.
 */
const PIECES = Object.entries(sentences.SENTENCES).flatMap(([subcommand, parts]) =>
  parts.map(part => ({ part, subcommand })))
const LABELED = PIECES.flatMap(({ part, subcommand }) =>
  typeof part === 'object' && 'blank' in part && part.labels
    ? [{ blank: part.blank, labels: part.labels, subcommand }]
    : [])
const BLANKS = PIECES.flatMap(({ part, subcommand }) =>
  typeof part === 'object' && 'blank' in part ? [{ blank: part.blank, subcommand }] : [])
const TURNED = PIECES.flatMap(({ part, subcommand }) =>
  typeof part === 'object' && 'flag' in part ? [{ flag: part.flag, subcommand }] : [])

/**
 * How many values the folder a blank opens offers for `option`, read through
 * the same call the folder makes.
 */
function offered(option: commands.Option): number {
  switch (blanks.kindOf(option)) {
    case 'choice' : return readings.choices(option).length
    case 'number' : return readings.presets(option).length
    case 'words'  : return readings.listed(option.name).length
  }
}

/**
 * The option named `name` that the subcommand named `subcommand` takes.
 */
const optionOf = (subcommand: string, name: string): commands.Option =>
  commands.SUBCOMMANDS.find(one => one.name === subcommand)!.options.find(option => option.name === name)!

/**
 * The values a label may spell for `option`, meaning each choice it offers
 * and, where it takes no default, the empty value it rests at.
 */
const offersOf = (option: commands.Option): string[] =>
  [...option.choices, ...option.default === null ? [''] : []]

/**
 * A sentence read aloud with each blank at its option's name and each flag's
 * words as they read while it is off.
 */
const read = (parts: readonly sentences.Piece[]): string => parts.map(part => {
  if (typeof part === 'string') return part
  if ('lead' in part) return part.lead
  return 'blank' in part ? part.blank : part.off
}).join('')

/**
 * Every number's presets whose option takes a default, and every blank for a
 * number whose option rests with no default, beside the labels its sentence
 * gives it.
 */
const DEFAULTED = Object.entries(sentences.PRESETS).filter(([name]) =>
  commands.SUBCOMMANDS.flatMap(subcommand => subcommand.options).find(option => option.name === name)!.default !== null)
const RESTING = PIECES.flatMap(({ part, subcommand }) =>
  typeof part === 'object' && 'blank' in part && part.blank in sentences.PRESETS
    && optionOf(subcommand, part.blank).default === null
    ? [{ blank: part.blank, labels: part.labels ?? {}, subcommand }]
    : [])

describe('the sentences', () => {
  it('give one sentence and no more to each subcommand a tab or an errand reaches', () => {
    expect(Object.keys(sentences.SENTENCES).toSorted())
      .toStrictEqual([...sentences.TABS, ...sentences.ANYTIME].map(tab => tab.subcommand).toSorted())
  })

  it.each(sentences.OFFERED)('name only the options $name takes, and read as one sentence', subcommand => {
    const parts = sentences.SENTENCES[subcommand.name]!
    expect(optionsOf(parts).filter(name => !subcommand.options.some(option => option.name === name))).toStrictEqual([])
    expect(read(parts)).toBeHouseSentence()
  })

  it.each(TURNED)('turn $flag on $subcommand only as a flag it takes', ({ flag, subcommand }) => {
    expect(optionOf(subcommand, flag).flag).toBe(true)
  })

  it.each(LABELED)('spell only values $blank offers on $subcommand', ({ blank, labels, subcommand }) => {
    expect(Object.keys(labels).filter(value => !offersOf(optionOf(subcommand, blank)).includes(value))).toStrictEqual([])
  })
})

describe('the blanks', () => {
  it.each(BLANKS)('open a picker holding a value for $blank on $subcommand', ({ blank, subcommand }) => {
    expect(offered(optionOf(subcommand, blank))).toBeGreaterThan(0)
  })

  it('find nothing to pick for an option of a kind no picker reads, such as free text', () => {
    expect(offered(optionOf('tidemark run', '--collection-short-name'))).toBe(0)
  })
})

describe('the tabs and the errands', () => {
  const MAINTAINER = new Set(['tidemark release', 'tidemark replay', 'tidemark update'])

  it('reach every subcommand but `tidemark release`, `tidemark replay`, and `tidemark update`, which only a maintainer runs, '
   + 'exactly once between them', () => {
    const reached = [...sentences.TABS, ...sentences.ANYTIME].map(tab => tab.subcommand)
    expect(reached.toSorted()).toStrictEqual(commands.SUBCOMMANDS.map(subcommand => subcommand.name)
      .filter(name => !MAINTAINER.has(name)).toSorted())
  })

  it('paint each tab and the errands in a hue the palette declares', () => {
    expect([...sentences.TABS.map(tab => tab.hue), sentences.ANYTIME_HUE].filter(hue => !(hue in PALETTE))).toStrictEqual([])
  })

  it('name each errand as a menu row names it', () => {
    expect(sentences.ANYTIME.map(errand => errand.name)).toStrictEqual([
      'See what was kept', 'Rebuild the catalog', 'Empty the data', 'Rebuild the comparison', 'Cite a study',
      'Count the downloads',
      'Fetch the coastline', 'Fetch the geoid', 'Fetch the GNSS rates', 'Fetch the tides',
      'Log in to AVISO+', 'Log in to USGS', 'Rebuild the departures', 'Pack the data', 'Play a talk',
      'Rebuild the schedule', 'Write the sweep’s tables'
    ])
  })
})

describe('the presets and the lists', () => {
  const options = commands.SUBCOMMANDS.flatMap(subcommand => subcommand.options)

  it.each(DEFAULTED)('offer the default of %s among its values', (name, scale) => {
    const option = options.find(one => one.name === name)!
    expect(scale.values).toContain(Number(option.default))
  })

  it.each(RESTING)('spell what $blank reads on $subcommand while it rests with no default', ({ labels }) => {
    expect(labels['']).toBeTruthy()
  })

  it('read a distance in kilometers and a thread count as requests in flight at once', () => {
    expect(sentences.PRESETS['--radius-m']!.shown(20_000)).toBe('20 km')
    expect(sentences.PRESETS['--radius-m']!.says(1000)).toBe('Every SWOT sample within 1 km of each gauge.')
    expect(sentences.PRESETS['--threads']!.says(8)).toBe('8 requests in flight at once.')
  })

  it('stand for arguments read by position alone', () => {
    const positional = new Set(options.filter(option => option.positional).map(option => option.name))
    expect(Object.keys(sentences.LISTS).filter(name => !positional.has(name))).toStrictEqual([])
  })
})
