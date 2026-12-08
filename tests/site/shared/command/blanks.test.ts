import { describe, expect, it } from 'vitest'

import * as blanks   from '../../../../docs/.vitepress/lib/shared/command/blanks.ts'
import * as commands from '../../../../docs/.vitepress/lib/shared/command/commands.ts'
import { listed }    from '../../../../docs/.vitepress/lib/shared/command/readings.ts'

const optionOf = (name: string): commands.Option =>
  commands.SUBCOMMANDS.flatMap(subcommand => subcommand.options).find(option => option.name === name)!

describe('the picker a blank opens', () => {
  it.each([
    { kind: 'words', name: 'GAUGES' },
    { kind: 'number', name: '--radius-m' },
    { kind: 'choice', name: '--quality-flag' }
  ])('is a $kind for $name', ({ kind, name }) => {
    expect(blanks.kindOf(optionOf(name))).toBe(kind)
  })
})

describe('what a blank reads', () => {
  it.each([
    { name: '--radius-m', reads: '20,000', value: '20000' },
    { name: '--radius-m', reads: '', value: '' },
    { name: '--quality-flag', reads: 'suspect', value: 'suspect' },
    { name: 'GAUGES', reads: 'every gauge the station catalog lists', value: '' },
    { name: 'GAUGES', reads: 'Port Clyde', value: 'Hohonu_tide_Port_Clyde_ME' },
    { name: 'GAUGES', reads: '2 gauges', value: 'Hohonu_tide_Port_Clyde_ME  Hohonu_tide_ME_JON' },
    { name: 'KEYS', reads: 'nobody2020', value: 'nobody2020' }
  ])('reads “$reads” for $name holding “$value”', ({ name, reads, value }) => {
    expect(blanks.labelOf(optionOf(name), value)).toBe(reads)
  })

  it.each<{ labels: Readonly<Record<string, string>>, name: string, reads: string, value: string }>([
    { labels: { navd88: 'NAVD 88' }, name: '--reference', reads: 'NAVD 88', value: 'navd88' },
    { labels: { '': 'all its' }, name: '--threads', reads: 'all its', value: '' }
  ])('spells $name holding “$value” as the sentence does where it spells it otherwise', ({ labels, name, reads, value }) => {
    expect(blanks.labelOf(optionOf(name), value, labels)).toBe(reads)
  })

  it('reads its widest for a number whose sentence spells its rest in words', () => {
    expect(blanks.widestOf(optionOf('--threads'), { '': 'all its' })).toBe('all its')
  })

  it.each([
    '--radius-m', '--quality-flag', 'GAUGES', 'KEYS', 'STEPS'
  ])('reads its widest for %s', name => {
    const option = optionOf(name)
    const held   = {
      choice : option.choices,
      number : ['1000', '50000'],
      words  : [
        '',
        ...listed(name).map(reading => reading.value),
        Array.from({ length: 12 }, (_, index) => `word${index}`).join(' ')
      ]
    }
    const widest = Math.max(...held[blanks.kindOf(option)].map(value => blanks.labelOf(option, value).length))
    expect(blanks.widestOf(option).length).toBeGreaterThanOrEqual(widest)
  })
})

describe('the words a blank lends the line', () => {
  it('shows a resting option by its name and default, and an argument by its placeholder', () => {
    expect(blanks.ghostOf(optionOf('--radius-m'))).toStrictEqual(['--radius-m', '5000'])
    expect(blanks.ghostOf(optionOf('GAUGES'))).toStrictEqual(['<gauges>'])
  })

  it('reads the words a list holds in the order a reader named them', () => {
    expect(blanks.namedIn(' b  a ')).toStrictEqual(['b', 'a'])
  })
})
