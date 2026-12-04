// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import * as catalog    from '../../../../../docs/.vitepress/lib/shared/catalog/catalog.ts'
import { CATALOG }     from '../../../../../docs/.vitepress/lib/shared/catalog/schemas.ts'
import { SITE_OF }     from '../../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import { ColumnChart } from '../../../../../docs/.vitepress/theme/components/catalog/chart.tsx'
import { MACHIAS }     from '../../../common/catalog/catalog.ts'
import { test }        from '../../../common/harness/mounting.ts'

/**
 * A gauge the chart names no town beside.
 */
const ROCKLAND = 'Greenstream_tide_ME_RKL'

/**
 * A town's name measured as a browser would, running past the plate's western
 * edge wherever it anchors its end there.
 */
function measured(this: SVGGraphicsElement): DOMRect {
  return new DOMRect(this.getAttribute('text-anchor') === 'end' ? -10 : 10, 0, 40, 10)
}

/**
 * A name measured as a browser would, running past the plate's eastern edge
 * wherever it anchors its start there.
 */
function crowded(this: SVGGraphicsElement): DOMRect {
  return new DOMRect(this.getAttribute('text-anchor') === 'start' ? CATALOG.chart.full - 10 : 10, 0, 40, 10)
}

/**
 * A name measured as a browser would where the plate leaves it room on either
 * side.
 */
const roomy = (): DOMRect => new DOMRect(10, 0, 40, 10)

/**
 * The hue `sensor` paints the value `value` in.
 */
const hueOf = (value: string): string => catalog.valuesOf('sensor').values.find(one => one.value === value)!.hue

/**
 * The chart of the column `column`, with whatever else `given` sets.
 */
const charted = (column: string, given: Record<string, unknown> = {}): VueWrapper =>
  mount(ColumnChart, { attachTo: document.body, props: { column, height: CATALOG.chart.wide, width: CATALOG.chart.full, ...given } })

/**
 * The pin standing for `station`.
 */
const pinOf = (chart: VueWrapper, station: string) => chart.get(`.tr-gauge[data-station="${SITE_OF.get(station)![0]!.station}"]`)

/**
 * Every town the chart names, beside the end of the name its pin anchors.
 */
const towns = (chart: VueWrapper): [string, string | undefined][] =>
  chart.findAll('[data-town]').map(town => [town.text(), town.attributes('text-anchor')])

describe('the pins', () => {
  test.each(['datum', 'retired', 'sensor'])('fills the pin of every place holding %s, and leaves the rest hollow', column => {
    const pins = charted(column).findAll('.tr-gauge')
    expect(pins.map(pin => pin.attributes('data-held') !== undefined))
      .toStrictEqual(pins.map(pin => catalog.heldAt(pin.attributes('data-station')!, column) !== null))
  })

  test('rings a pier whose two sensors hold two values in the second value’s hue', () => {
    const pin       = pinOf(charted('sensor'), MACHIAS[0]!)
    const { style } = pin.element as HTMLElement
    expect([pin.attributes('data-split') !== undefined, style.getPropertyValue('--tm-hue'), style.getPropertyValue('--tm-catalog-ring')])
      .toStrictEqual([true, hueOf('radar'), hueOf('ultrasonic')])
  })

  test('dims every pin the lit value leaves out', () => {
    const lit  = new Set(catalog.valuesOf('sensor').values[0]!.stations)
    const pins = charted('sensor', { lit: 0 }).findAll('.tr-gauge')
    expect(pins.map(pin => pin.attributes('data-dim') !== undefined))
      .toStrictEqual(pins.map(pin => !SITE_OF.get(pin.attributes('data-station')!)!.some(one => lit.has(one.station))))
  })

  test('rings the pin a reader holds', () => {
    expect(charted('datum', { pinned: 'NWLON_8410140' }).findAll('[data-pinned]').map(pin => pin.attributes('data-station'))).toStrictEqual(['NWLON_8410140'])
  })

  test('opens the pin in focus and fades every other', () => {
    const chart = charted('datum', { focus: 'NWLON_8410140' })
    expect(chart.findAll('.tr-gauge[data-open]').map(pin => pin.attributes('data-station'))).toStrictEqual(['NWLON_8410140'])
    expect(chart.findAll('.tr-gauge[data-faded]')).toHaveLength(chart.findAll('.tr-gauge').length - 1)
  })

  test('sweeps a new column’s hues along the coast, west to east', () => {
    const sweeps = charted('datum').findAll('.tr-gauge').map(pin => Number((pin.element as HTMLElement).style.getPropertyValue('--tm-catalog-sweep')))
    expect(sweeps).toStrictEqual(sweeps.toSorted((one, two) => one - two))
  })

  test('repaints its pins once the column changes', async () => {
    const chart = charted('retired')
    await chart.setProps({ column: 'station' })
    expect(chart.findAll('.tr-gauge').filter(pin => pin.attributes('data-held') === undefined)).toStrictEqual([])
  })

  test('draws its pins again once its plate takes a new width', async () => {
    const chart = charted('retired')
    await chart.setProps({ width: CATALOG.chart.full / 2 })
    await nextTick()
    expect(chart.findAll('.tr-gauge[data-held]')).toHaveLength(1)
  })
})

describe('the towns', () => {
  test('names each town beside its pin, hidden from a screen reader, on the side the coast leaves clear', () => {
    const chart = charted('datum')
    expect(towns(chart)).toStrictEqual(CATALOG.towns.map(town => [town.text, { east: 'start', south: 'middle', west: 'end' }[town.side]]))
    expect(chart.findAll('[data-town]').filter(town => town.attributes('aria-hidden') !== 'true')).toStrictEqual([])
  })

  test('names the gauge in focus where no town stands beside it, fading every town', async () => {
    const chart = charted('datum')
    await chart.setProps({ focus: ROCKLAND })
    const focused = chart.get('[data-focus]')
    expect([focused.text(), chart.findAll('[data-town][data-faded]').length]).toStrictEqual([catalog.placeOf(ROCKLAND), CATALOG.towns.length])
  })

  test('names a gauge in focus on the coast’s eastern stretch to the west of its pin', async () => {
    const chart = charted('datum')
    await chart.setProps({ focus: MACHIAS[0] })
    expect(chart.get('[data-focus]').attributes('text-anchor')).toBe('end')
  })

  test('names a town in focus once, further off its pin', async () => {
    const chart = charted('datum')
    const x     = Number(chart.findAll('[data-town]')[0]!.attributes('x'))
    await chart.setProps({ focus: CATALOG.towns[0]!.station })
    const focused = chart.get('[data-focus]')
    expect([chart.findAll('[data-town]').length, focused.text()]).toStrictEqual([CATALOG.towns.length, CATALOG.towns[0]!.text])
    expect(Number(focused.attributes('x'))).toBeLessThan(x)
  })

  test.each([
    { anchor: 'start', measure: roomy,   where: 'east, where the plate leaves it room' },
    { anchor: 'end',   measure: crowded, where: 'west, where it would run past the plate’s eastern edge' }
  ])('names a gauge in focus near the coast’s western end to its $where', async ({ anchor, measure }) => {
    vi.spyOn(SVGGraphicsElement.prototype, 'getBBox').mockImplementation(measure)
    const chart = charted('datum')
    await chart.setProps({ focus: ROCKLAND })
    expect(chart.get('[data-focus]').attributes('text-anchor')).toBe(anchor)
  })

  test('stands a name on the other side of its pin where it would run past the plate', () => {
    vi.spyOn(SVGGraphicsElement.prototype, 'getBBox').mockImplementation(measured)
    expect(towns(charted('datum')).map(([, anchor]) => anchor))
      .toStrictEqual(CATALOG.towns.map(town => ({ east: 'start', south: 'middle', west: 'start' })[town.side]))
  })
})

describe('reaching a gauge', () => {
  test.each([
    { event: 'pointermove', leave: 'pointerleave', named: 'pointing at' },
    { event: 'focusin',     leave: 'focusout',     named: 'focusing on' }
  ])('reports the gauge a reader is $named, and none once they leave', async ({ event, leave }) => {
    const chart = charted('datum')
    await pinOf(chart, 'NWLON_8410140').trigger(event)
    await chart.trigger(leave)
    expect(chart.emitted('point')).toStrictEqual([['NWLON_8410140'], [null]])
  })

  test.each([
    { event: 'click',   init: {}               },
    { event: 'keydown', init: { key: 'Enter' } },
    { event: 'keydown', init: { key: ' ' }     }
  ])('holds the gauge a $event lands on', async ({ event, init }) => {
    const chart = charted('datum')
    await pinOf(chart, 'NWLON_8410140').trigger(event, init)
    expect(chart.emitted('pin')).toStrictEqual([['NWLON_8410140']])
  })

  test('lets a held pier go on a press of its pin', async () => {
    const chart = charted('sensor', { pinned: MACHIAS[1] })
    await pinOf(chart, MACHIAS[0]!).trigger('click')
    expect(chart.emitted('pin')).toStrictEqual([[null]])
  })

  test('reports no gauge while a pointer moves over the plate off every pin', async () => {
    const chart = charted('datum')
    await chart.get('[data-plate]').trigger('pointermove')
    expect(chart.emitted('point')).toStrictEqual([[null]])
  })

  test('holds nothing where a press lands off every pin', async () => {
    const chart = charted('datum')
    await chart.get('[data-plate]').trigger('click')
    expect(chart.emitted('pin')).toBeUndefined()
  })
})
