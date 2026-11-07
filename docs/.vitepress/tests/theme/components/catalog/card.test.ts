// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { describe, expect }                 from 'vitest'

import * as catalog                       from '../../../../lib/shared/catalog/catalog.ts'
import { CATALOG }                        from '../../../../lib/shared/catalog/schemas.ts'
import { sites }                          from '../../../../lib/shared/gauges/map/stations.ts'
import { ColumnChart }                    from '../../../../theme/components/catalog/chart.tsx'
import { MACHIAS, chipOf, dotOf, placed } from '../../../common/catalog/catalog.ts'
import { browser, overfineOn, test }      from '../../../common/harness/mounting.ts'

const CLYDE = 'Hohonu_tide_Port_Clyde_ME'

/**
 * The reading the card's foot shows, of every reading its stack holds.
 */
const footOf = (figure: VueWrapper) => figure.get('[data-foot] .tm-stack-now')

/**
 * What a row of the card's key reads, its value or the word naming its gauges,
 * beside how many gauges hold it.
 */
const keyedAs = (row: DOMWrapper<Element>): string[] =>
  [...row.element.children].slice(1).map(part => part.textContent ?? '')

/**
 * What the card's key reads for `one`, a value of the column picked.
 */
const keying = (one: catalog.Value): string[] => [one.value ?? 'Empty', String(one.stations.length)]

/**
 * How a dot in the row reads `station` out, with what it holds in the column
 * `name`.
 */
const readOut = (name: string) => (station: string): string => `${catalog.placeOf(station)}, ${catalog.valueAt(station, name) ?? 'empty'}`

/**
 * Which values of `sensor` dim once the one at `index` lights.
 */
const litAt = (index: number): boolean[] => catalog.valuesOf('sensor').values.map((_, at) => at !== index)

describe('the card’s band', () => {
  test('names every column in one stack, showing the picked one beside the places filling it', async () => {
    const figure = placed()
    await chipOf(figure, 'station').trigger('click')
    const names = figure.findAll('.tm-card-band .tm-stack-layer')
    const shown = names.find(name => !name.attributes('inert'))!
    expect([names.length, shown.get('code').text(), shown.findAll('code + span > span').map(one => one.text())])
      .toStrictEqual([catalog.COLUMNS.length, 'station', ['ERDDAP', 'CO-OPS']])
  })

  test.each(['station', 'retired', 'survey_date'])('rings every gauge around how many hold %s', async name => {
    const figure = placed()
    await chipOf(figure, name).trigger('click')
    expect([
      figure.findAll('p[role="img"] path').length,
      figure.findAll('p[role="img"] path').filter(arc => arc.classes('stroked-muted-shown/30')).length,
      figure.get('p[role="img"] b').text(),
      figure.get('p[role="img"]').attributes('aria-label'),
      figure.get('p[role="img"]').attributes('role')
    ]).toStrictEqual([
      catalog.GAUGES,
      catalog.GAUGES - catalog.heldBy(name),
      String(catalog.heldBy(name)),
      `${catalog.heldBy(name)} of the ${catalog.GAUGES} gauges hold a value`,
      'img'
    ])
  })
})

describe('the card’s key', () => {
  test('sets a row out for each value, counting the gauges holding it, empty last', async () => {
    const figure = placed()
    await chipOf(figure, 'sensor').trigger('click')
    expect(figure.findAll('[data-row]').map(keyedAs)).toStrictEqual(catalog.valuesOf('sensor').values.map(keying))
  })

  test('names a value of its own at nearly every gauge as such', async () => {
    const figure = placed()
    await chipOf(figure, 'station').trigger('click')
    expect(figure.get('[data-row]').text()).toContain('A value of its own')
  })

  test.each([
    { event: 'pointerenter', leave: 'pointerleave' },
    { event: 'focus',        leave: 'blur'         }
  ])('lights a value on $event and dims every other, letting it go on $leave', async ({ event, leave }) => {
    const figure = placed()
    await chipOf(figure, 'sensor').trigger('click')
    const [first] = figure.findAll('[data-row]')
    await first!.trigger(event)
    expect(figure.findAll('[data-row]').map(row => row.attributes('data-off') !== undefined)).toStrictEqual(litAt(0))
    expect(figure.findAll('div[aria-hidden="true"] > span').map(run => run.attributes('data-off') !== undefined)).toStrictEqual(litAt(0))
    await first!.trigger(leave)
    expect(figure.findAll('[data-off]')).toStrictEqual([])
  })

  test('lights a value from its run along the bar, each run as long as its share of the gauges', async () => {
    const figure = placed()
    await chipOf(figure, 'sensor').trigger('click')
    const runs = figure.findAll('div[aria-hidden="true"] > span')
    expect(runs.map(run => (run.element as HTMLElement).style.flexGrow)).toStrictEqual(catalog.valuesOf('sensor').values.map(one => String(one.stations.length)))
    await runs[1]!.trigger('pointerenter')
    expect(figure.findAll('[data-row]').map(row => row.attributes('data-off') !== undefined)).toStrictEqual(litAt(1))
    await runs[1]!.trigger('pointerleave')
    expect(figure.findAll('[data-off]')).toStrictEqual([])
  })
})

describe('the row of gauges along the coast', () => {
  test('sets a dot out for every gauge from west to east, read out with what it holds', async () => {
    const figure = placed()
    await chipOf(figure, 'datum').trigger('click')
    expect(figure.findAll('[data-gauge]').map(dot => dot.attributes('aria-label')))
      .toStrictEqual(catalog.ALONG.map(readOut('datum')))
  })

  test('names the chart’s towns beneath their dots, the ones at either end set inward', () => {
    const towns = placed().findAll('[data-along] li > span')
    expect(towns.map(town => town.text())).toStrictEqual(CATALOG.towns.toSorted((one, two) => catalog.ALONG.indexOf(one.station) - catalog.ALONG.indexOf(two.station)).map(town => town.text))
    expect([towns[0]!.classes('left-0'), towns.at(-1)!.classes('right-0')]).toStrictEqual([false, true])
  })

  test('grows the dots of every sensor on the pier a reader points at, and fades the rest', async () => {
    const figure = placed()
    await dotOf(figure, MACHIAS[0]!).trigger('pointerenter')
    expect(figure.findAll('[data-gauge][data-here]')).toHaveLength(MACHIAS.length)
    expect(figure.findAll('[data-gauge][data-faded]')).toHaveLength(catalog.ALONG.length - MACHIAS.length)
    await dotOf(figure, MACHIAS[0]!).trigger('pointerleave')
    expect(figure.findAll('[data-here]')).toStrictEqual([])
  })

  test('holds a gauge pressed, and lets it go on a second press', async () => {
    const figure = placed()
    const dot    = dotOf(figure, 'NWLON_8410140')
    await dot.trigger('click')
    expect([dot.attributes('aria-pressed'), footOf(figure).get('.tm-stamp').text()]).toStrictEqual(['true', 'Held'])
    await dot.trigger('click')
    expect([dot.attributes('aria-pressed'), footOf(figure).find('.tm-stamp').exists()]).toStrictEqual(['false', false])
  })

  test('lets a pier go on a press of either of its sensors once one is held', async () => {
    const figure = placed()
    await dotOf(figure, MACHIAS[0]!).trigger('click')
    expect(figure.findAll('[data-gauge][aria-pressed="true"]')).toHaveLength(MACHIAS.length)
    await dotOf(figure, MACHIAS[1]!).trigger('click')
    expect(figure.findAll('[data-gauge][aria-pressed="true"]')).toStrictEqual([])
  })

  test('points at a gauge the keyboard’s focus stops on, and at none once it leaves', async () => {
    const figure = placed()
    await dotOf(figure, 'NWLON_8410140').trigger('focus')
    expect(footOf(figure).get('[data-named]').text()).toBe('Eastport')
    await dotOf(figure, 'NWLON_8410140').trigger('blur')
    expect(footOf(figure).find('[data-named]').exists()).toBe(false)
  })
})

describe('the card’s foot', () => {
  test('says which gauges hold the column at rest', async () => {
    const figure = placed()
    await chipOf(figure, 'retired').trigger('click')
    expect(footOf(figure).text()).toBe(catalog.whoHolds('retired'))
  })

  test('names the gauge in focus beside what each sensor there holds, or the word empty', async () => {
    const figure = placed()
    await chipOf(figure, 'sensor').trigger('click')
    await dotOf(figure, MACHIAS[0]!).trigger('pointerenter')
    expect(footOf(figure).text()).toBe(`${catalog.placeOf(MACHIAS[0]!)}radarultrasonic`)
    await chipOf(figure, 'retired').trigger('click')
    expect(footOf(figure).text()).toBe(`${catalog.placeOf(MACHIAS[0]!)}emptyempty`)
  })

  test('names a gauge with no sensor beside the word empty under the sensor column', async () => {
    const figure = placed()
    await chipOf(figure, 'sensor').trigger('click')
    await dotOf(figure, CLYDE).trigger('pointerenter')
    expect(footOf(figure).text()).toBe(`${catalog.placeOf(CLYDE)}empty`)
  })

  test('sets a value of its own at nearly every gauge apart from a value many gauges share', async () => {
    const figure = placed()
    await chipOf(figure, 'station').trigger('click')
    await dotOf(figure, 'NWLON_8410140').trigger('pointerenter')
    expect(footOf(figure).find('[data-named] + span > :last-child').text()).toBe('NWLON_8410140')
  })

  test('keeps each value the gauge in focus holds beside its own swatch', async () => {
    const figure = placed()
    await chipOf(figure, 'sensor').trigger('click')
    await dotOf(figure, MACHIAS[0]!).trigger('pointerenter')
    expect(footOf(figure).findAll('span').filter(one => one.find('span[aria-hidden]').exists()).map(one => [one.find('span[aria-hidden]').exists(), one.text()]))
      .toStrictEqual([[true, 'radar'], [true, 'ultrasonic']])
  })

  test('stands a reading for each place, pointed at and held, behind the rest line, whichever it shows', async () => {
    const figure   = placed()
    const every    = sites().flatMap(([one]) => [false, true].map(held => [held, catalog.placeOf(one!.station)]))
    const readings = (): [boolean, string][] => figure.findAll('[data-foot] .tm-stack-layer').slice(1)
      .map(layer => [layer.find('.tm-stamp').exists(), layer.get('[data-named]').text()])
    await chipOf(figure, 'retired').trigger('click')
    const resting = readings()
    await dotOf(figure, MACHIAS[0]!).trigger('click')
    expect(figure.get('[data-foot] .tm-stack-layer').text()).toBe(catalog.whoHolds('retired'))
    expect([resting, readings()]).toStrictEqual([every, every])
  })
})

describe('the card’s chart', () => {
  test('draws the chart for the column shown at the plate’s full width on a desktop', async () => {
    const figure = placed()
    await chipOf(figure, 'vendor').trigger('click')
    expect(figure.getComponent(ColumnChart).props()).toMatchObject({ column: 'vendor', height: CATALOG.chart.wide, width: CATALOG.chart.full })
  })

  test.each([
    { height: CATALOG.chart.narrow, width: 390 },
    { height: CATALOG.chart.narrow, width: 639 },
    { height: CATALOG.chart.wide, width: 640 }
  ])('draws the chart $height tall in a window $width wide, shorter beneath 40rem', ({ height, width }) => {
    browser().setViewport({ width })
    expect(placed().getComponent(ColumnChart).props('height')).toBe(height)
  })

  test('points at and holds the gauge the chart reports', async () => {
    const figure = placed()
    const chart  = figure.getComponent(ColumnChart)
    chart.vm.$emit('point', 'NWLON_8418150')
    chart.vm.$emit('pin', 'NWLON_8410140')
    await figure.vm.$nextTick()
    expect(chart.props()).toMatchObject({ focus: 'NWLON_8418150', pinned: 'NWLON_8410140' })
  })
})

describe('the room the foot keeps', () => {
  test('keeps each reading the room of two lines, and of three under 40rem, where a long value wraps onto a third', () => {
    const lines = placed().findAll('[data-foot] p')
    expect(lines.map(line => [line.classes('min-h-two-lines'), line.classes('max-40:min-h-three-lines')])).toStrictEqual(lines.map(() => [true, true]))
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(placed())).toStrictEqual([])
  })
})
