// @vitest-environment happy-dom
import { PAUSES }           from '@tidemark/kit/drawing'
import { describe, expect } from 'vitest'

import * as catalog              from '../../../../lib/shared/catalog/catalog.ts'
import { CATALOG }               from '../../../../lib/shared/catalog/schemas.ts'
import { chipOf, dotOf, placed } from '../../../common/catalog/catalog.ts'
import { pick, pressOn }         from '../../../common/harness/controls.ts'
import { after, test }           from '../../../common/harness/mounting.ts'

/**
 * The gauge at Portland, which the CO-OPS lists and the ERDDAP does not.
 */
const PORTLAND = 'NWLON_8418150'

describe('the ledger’s rows', () => {
  test('heads a row for each place, counting the columns it fills, with Either for the columns two places fill', () => {
    const figure = placed()
    const heads  = figure.findAll('.tm-catalog-head').map(head => [head.get('.tm-catalog-head-name').text(), head.get('.tm-catalog-head-count').text()])
    expect(heads).toStrictEqual(CATALOG.places.map(place => [place.short, String(catalog.COLUMNS.filter(column => column.places.includes(place)).length)]))
    expect(figure.get('.tm-catalog-either').text()).toBe('Either')
  })

  test('brackets the heads of the two services filling the shared row, from the ERDDAP’s row, the first, to the CO-OPS row, the third', () => {
    expect(placed().get('.tm-catalog-bracket').attributes('style')).toBe('--tm-catalog-rows: 1 / 4;')
  })

  test('sets a chip for every column, counted out of the gauges holding it', () => {
    const labels = placed().findAll('.tm-catalog-chip').map(chip => chip.attributes('aria-label'))
    expect(labels.toSorted()).toStrictEqual(catalog.COLUMNS.map(column => `${column.name}, held by ${catalog.heldBy(column.name)} of ${catalog.GAUGES} gauges`).toSorted())
  })

  test('gathers columns sharing a stem into one compound chip, the stem set once', () => {
    expect(placed().findAll('.tm-catalog-compound').map(compound =>
      [compound.get('.tm-catalog-stem').text(), compound.findAll('.tm-catalog-chip-name').map(name => name.text())]))
      .toStrictEqual([
        ['datum_', ['accepted', 'epoch']],
        ['vdatum_', ['offset_m', 'uncertainty_m']],
        ['navd88_', ['offset_m', 'offset_route', 'offset_uncertainty_m']],
        ['survey_', ['date', 'frame', 'geoid', 'method', 'uncertainty_m']]
      ])
  })

  test.each(catalog.COLUMNS.map(column => [column.name, catalog.emptied(column.name)] as const))(
    'draws the chip of %s with a broken edge where no gauge holds it: %s',
    (name, empty) => {
      expect(chipOf(placed(), name).classes('tm-catalog-chip-empty')).toBe(empty)
    })
})

describe('picking a column', () => {
  test('picks the column pressed and opens the place it is filled from', async () => {
    const figure = placed()
    await chipOf(figure, 'coops_id').trigger('click')
    expect([chipOf(figure, 'coops_id').attributes('aria-pressed'), figure.get('.tm-catalog-head-lit').text()])
      .toStrictEqual(['true', expect.stringContaining('CO-OPS')])
  })

  test('shows a column on the card while a reader points at its chip, and the picked one after', async () => {
    const figure = placed()
    const shown  = () => figure.get('.tm-catalog-names .tm-stack-now').text()
    await chipOf(figure, 'vendor').trigger('pointerenter')
    expect(shown()).toContain('vendor')
    await chipOf(figure, 'vendor').trigger('pointerleave')
    await after(PAUSES.reach)
    expect(shown()).toContain(catalog.GROUPS[0]!.columns[0]!.name)
  })
})

describe('opening a place with the keys', () => {
  test.each([
    { key: 'End', place: 'Previous table' }
  ])('opens the place $key lands on among the heads and picks a column it fills', async ({ key, place }) => {
    const figure = placed()
    await pressOn(figure, key)
    const filled = catalog.COLUMNS.filter(column => column.places.some(one => one.short === place)).map(column => column.name)
    expect([figure.get('.tm-catalog-head-lit').text(), filled]).toStrictEqual([expect.stringContaining(place), expect.arrayContaining([figure.get('[aria-pressed="true"].tm-catalog-chip .tm-catalog-chip-name').text()])])
  })
})

describe('keeping a place open', () => {
  test('keeps the place open where either service fills the column pressed', async () => {
    const figure = placed()
    await chipOf(figure, 'coops_id').trigger('click')
    await chipOf(figure, 'station').trigger('click')
    expect(figure.get('.tm-catalog-head-lit').text()).toContain('CO-OPS')
  })

  test('opens a place pressed on its head, and shows a place pointed at ahead of the one open', async () => {
    const figure = placed()
    const [, coops, hohonu] = figure.findAll('.tm-catalog-head')
    await pick(coops!)
    await hohonu!.trigger('pointerenter')
    expect(figure.findAll('.tm-catalog-head-lit').map(head => head.get('.tm-catalog-head-name').text())).toStrictEqual(['Hohonu'])
    await hohonu!.trigger('pointerleave')
    expect(figure.findAll('.tm-catalog-head-lit').map(head => head.get('.tm-catalog-head-name').text())).toStrictEqual(['CO-OPS'])
  })

  test('lights the bracket and the Either row while either service shows', async () => {
    const figure = placed()
    expect(figure.get('.tm-catalog-bracket').classes()).toContain('tm-catalog-bracket-lit')
    await pick(figure.findAll('.tm-catalog-head')[3]!)
    expect(figure.get('.tm-catalog-bracket').classes()).not.toContain('tm-catalog-bracket-lit')
  })
})

describe('walking the chips with the keyboard', () => {
  test.each([
    { at: 0,  key: 'ArrowRight', to: 1  },
    { at: 1,  key: 'ArrowLeft',  to: 0  },
    { at: 0,  key: 'ArrowUp',    to: -1 },
    { at: -1, key: 'ArrowDown',  to: 0  },
    { at: 3,  key: 'Home',       to: 0  },
    { at: 3,  key: 'End',        to: -1 }
  ])('moves the focus from chip $at to chip $to on $key, wrapping at either end', async ({ at, key, to }) => {
    const chips = placed().findAll<HTMLElement>('.tm-catalog-chip')
    const from  = chips.at(at)!
    from.element.focus()
    await from.trigger('keydown', { key })
    expect(document.activeElement).toBe(chips.at(to)!.element)
  })

  test('leaves a key the walk takes no step for to the page', async () => {
    const chip = placed().get<HTMLElement>('.tm-catalog-chip')
    chip.element.focus()
    await chip.trigger('keydown', { key: 'a' })
    expect(document.activeElement).toBe(chip.element)
  })
})

describe('the ledger reading a gauge', () => {
  test('says how to read the chips at rest', () => {
    expect(placed().get('.tm-catalog-reading').text()).toBe(`Each bar is a column’s share of the ${catalog.GAUGES} gauges · point at a gauge for its row`)
  })

  test('reads each chip’s value at the gauge pointed at, naming it', async () => {
    const figure = placed()
    await dotOf(figure, PORTLAND).trigger('pointerenter')
    expect([figure.get('.tm-catalog-reading').text(), chipOf(figure, 'coops_id').attributes('aria-label')])
      .toStrictEqual(['The row atPortland', `coops_id, ${catalog.heldAt(PORTLAND, 'coops_id')} at Portland`])
  })

  test('marks a chip whose column the gauge leaves empty', async () => {
    const figure = placed()
    const empty  = catalog.COLUMNS.find(column => catalog.valueAt(PORTLAND, column.name) === null)!.name
    await dotOf(figure, PORTLAND).trigger('pointerenter')
    expect([chipOf(figure, empty).classes('tm-catalog-chip-none'), chipOf(figure, empty).get('.tm-catalog-chip-line').text()])
      .toStrictEqual([true, 'empty'])
  })

  test('says the row is held while a reader holds the gauge', async () => {
    const figure = placed()
    await dotOf(figure, PORTLAND).trigger('click')
    expect(figure.get('.tm-catalog-reading').text()).toBe('Held · the row atPortland')
  })
})
