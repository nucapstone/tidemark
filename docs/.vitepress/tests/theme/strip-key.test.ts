// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as marks             from '../../lib/shared/marks.ts'
import { tone }               from '../../lib/shared/paint.ts'
import { CoastMap }           from '../../theme/components/coast-map.ts'
import { READINGS, StripKey } from '../../theme/components/strip-key.ts'
import { marksIn }            from '../common/markup.ts'
import { test }               from '../common/mounting.ts'

/**
 * Every class the drawn key carries that names a key, which is how two keys
 * could meet.
 */
const keyClasses = (drawn: VueWrapper): Set<string> =>
  new Set([drawn, ...drawn.findAll('[class]')].flatMap(one => one.classes())
    .filter(name => name.startsWith('tm-') && name.includes('key')))

const rack = (): VueWrapper => mount({ render: StripKey })

describe('the key', () => {
  test('names one entry per mark the drawing carries', () => {
    expect(rack().findAll('.tm-key')).toHaveLength(READINGS.length)
  })

  test.each(READINGS)('says what the $name records in a full sentence', reading => {
    expect(reading.says).toBeHouseSentence()
  })

  // A swatch is its own document, where a gradient reference resolves against nothing.
  test.each(READINGS)('draws the $name swatch from the marks the recorder declares', reading => {
    const drawn = marks.key(reading.mark)
    expect(drawn.startsWith('<svg ')).toBe(true)
    expect([...marksIn(drawn)].some(mark => mark.startsWith('tr-'))).toBe(true)
    expect(drawn).not.toContain('url(#')
  })

  test('states every entry at rest, without a control to open one', () => {
    const key = rack()
    expect(key.findAll('button, [tabindex]')).toHaveLength(0)
    for (const reading of READINGS) expect(key.text()).toContain(reading.name)
  })

  test('sets the letter beside the three lengths and leaves the other two without one', () => {
    expect(READINGS.filter(reading => reading.letter).map(reading => reading.letter))
      .toStrictEqual(['h', 'd', 'z'])
  })

  test('paints each letter in its length’s hue, under the drawings’ own slots', () => {
    const key = rack()
    expect(key.classes()).toContain('tr')
    expect(key.findAll('.tm-key-letter').map(letter => letter.classes()))
      .toStrictEqual((['h', 'd', 'z'] as const).map(letter => ['tm-key-letter', tone(letter)]))
  })
})

describe('the classes the two keys carry', () => {
  // A class both keys named would style each other's rows, stacking one key's words on the other's.
  test('keeps the chart’s key off every class the strip’s key already owns', () => {
    const strip = keyClasses(rack())
    const chart = keyClasses(mount(CoastMap))
    expect([strip.has('tm-key-name'), chart.has('tm-chart-key-name')]).toStrictEqual([true, true])
    expect([...chart].filter(one => strip.has(one))).toStrictEqual([])
  })
})
