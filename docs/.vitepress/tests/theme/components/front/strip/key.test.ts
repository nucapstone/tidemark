// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import { LENGTH_ORDER, lettered } from '../../../../../lib/shared/drawing/letters.ts'
import * as marks                 from '../../../../../lib/shared/drawing/marks.ts'
import * as paint                 from '../../../../../lib/shared/drawing/paint.ts'
import { ENTRIES, type KeyEntry } from '../../../../../lib/shared/front/strip/strip.ts'
import { CoastMap }               from '../../../../../theme/components/gauges/map/coast-map.ts'
import { READINGS, StripKey }     from '../../../../../theme/components/front/strip/key.ts'
import { marksIn }                from '../../../../common/harness/markup.ts'
import { test }                   from '../../../../common/harness/mounting.ts'

/**
 * Every class the drawn key carries that names a key, which is how two keys
 * could meet.
 */
const keyClasses = (drawn: VueWrapper): Set<string> =>
  new Set([drawn, ...drawn.findAll('[class]')].flatMap(one => one.classes())
    .filter(name => name.startsWith('tm-') && name.includes('key')))

const rack = (lit?: KeyEntry): VueWrapper => mount({ render: () => StripKey(lit) })

describe('the key', () => {
  test('names one tile per entry the drawing gathers its marks under, in the order it lists them', () => {
    const tiles = rack().findAll('.tm-key-tile')
    expect(tiles.map(tile => tile.attributes('data-entry'))).toStrictEqual([...ENTRIES])
  })

  test('stands every tile on a bubble of its own', () => {
    expect(rack().findAll('.tm-key-tile').every(tile => tile.classes('tm-bubble'))).toBe(true)
  })

  // A tile reads its hue off the drawing's own slot, so it takes each scheme's paint as the marks do.
  test.each([
    { entry: 'h',     slot: 'accent' },
    { entry: 'd',     slot: 'stand'  },
    { entry: 'z',     slot: 'solve'  },
    { entry: 'place', slot: 'trace'  },
    { entry: 'pass',  slot: 'trace'  }
  ] as const)('rings the $entry tile in the $slot paint its marks are drawn in', ({ entry, slot }) => {
    expect(rack().get(`.tm-key-tile[data-entry="${entry}"]`).attributes('style')).toContain(paint.token(slot))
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

  test('states every entry at rest, each tile a stop for the keyboard’s focus rather than '
     + 'a control to open', () => {
    const key = rack()
    expect([key.findAll('button'), key.findAll('.tm-key-tile').map(tile => tile.attributes('tabindex'))])
      .toStrictEqual([[], READINGS.map(() => '0')])
    for (const reading of READINGS) expect(key.text()).toContain(reading.name)
  })

  test('sets a letter beside the three lengths alone, as a page sets the length it names', () => {
    const set = rack().findAll('.tm-key-letter')
    expect(set.map(letter => [letter.element.tagName, letter.classes().join(' ')]))
      .toStrictEqual(LENGTH_ORDER.map(letter => ['VAR', `tm-key-letter ${lettered(letter)}`]))
  })
})

describe('lighting an entry', () => {
  test('lights the tile a reader points at and dims the rest of the key', () => {
    const key = rack('z')
    expect(key.classes()).toContain('tm-key-lighting')
    expect(key.findAll('.tm-key-lit').map(tile => tile.attributes('data-entry'))).toStrictEqual(['z'])
  })

  test('dims no tile while a reader points at none', () => {
    const key = rack()
    expect([key.classes('tm-key-lighting'), key.findAll('.tm-key-lit')]).toStrictEqual([false, []])
  })
})

describe('the classes the two keys carry', () => {
  // A class both keys named would style each other's rows, stacking one key's words on the other's.
  test('keeps the chart’s key off every class the strip’s key already owns', () => {
    const strip = keyClasses(rack())
    const chart = keyClasses(mount(CoastMap))
    expect([strip.has('tm-key-name'), chart.has('tm-mark-key-name')]).toStrictEqual([true, true])
    expect([...chart].filter(one => strip.has(one))).toStrictEqual([])
  })
})
