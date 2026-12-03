// @vitest-environment happy-dom
import { PAUSES }                 from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h }                      from 'vue'

import * as records     from '../../../../../docs/.vitepress/lib/shared/findings/records.ts'
import * as tides       from '../../../../../docs/.vitepress/lib/shared/findings/tides.ts'
import { ShortRecords } from '../../../../../docs/.vitepress/theme/components/findings/short.tsx'
import { wordsOf }      from '../../../common/findings/tides.ts'
import * as harness     from '../../../common/harness/mounting.ts'

const { after, test } = harness

/**
 * What each gauge's tile reads, in the order the tiles stand.
 */
const TILES = records.GAUGES.map(gauge =>
  `${records.namedOf(gauge)}${gauge.days.toLocaleString('en-US')}d`)

/**
 * Where each hit of the large target stands.
 */
const landedIn = (widget: VueWrapper): string[] => largeIn(widget).findAll('[data-part=hit]')
  .map(hit => `${hit.attributes('cx')} ${hit.attributes('cy')}`)

const largeIn = (widget: VueWrapper) => widget.get('svg[role=group]')

const noteIn = (widget: VueWrapper) => wordsOf(widget, 'note')[0]

const saidIn = (widget: VueWrapper) => largeIn(widget).attributes('aria-label')

const tileOf = (widget: VueWrapper, named: string) =>
  widget.findAll('li button').find(tile => tile.text().startsWith(named))!

describe('the short records figure', () => {
  test('sets a tile for each gauge, shortest record first, its days on a chip', () => {
    const tiles = mount(ShortRecords).findAll('li button').map(tile => tile.text())
    expect(tiles).toStrictEqual(TILES)
  })

  test('opens on the first gauge past 200 days, its worst departures set large', () => {
    const widget = mount(ShortRecords)
    const fort   = records.GAUGES.find(gauge => gauge.place === 'Fort Popham')!
    expect(widget.get('button[aria-pressed=true]').text()).toBe('Fort Popham258d')
    expect(widget.text()).toContain('Phippsburg258 days of record')
    expect(saidIn(widget)).toBe(records.gaugeSaid(fort))
    expect(widget.text()).toContain(`Worst height${fort.worst.height}`)
    expect(widget.text()).toContain(`Worst timing${fort.worst.minutes}`)
  })

  test('draws the gauge a reader presses, naming its hits from the highest', async () => {
    const widget = mount(ShortRecords)
    await tileOf(widget, 'Lindsey Brook').trigger('click')
    expect(widget.get('button[aria-pressed=true]').text()).toBe('Lindsey Brook69d')
    expect(saidIn(widget)).toMatch(/^Lindsey Brook, Rockland, 69 days of record, fit 26 times/u)
    expect(wordsOf(widget, 'name')).toHaveLength(tides.WAVES.length)
  })

  test('lays the hits of the gauge a reader points at dashed beneath the picked one’s', async () => {
    const widget = mount(ShortRecords)
    expect(largeIn(widget).findAll('[data-part=ghost]')).toStrictEqual([])
    expect(noteIn(widget)).toMatch(/^Point at a tile/u)
    await tileOf(widget, 'Port Clyde').trigger('pointerenter')
    expect(noteIn(widget)).toBe('Dashed: Port Clyde, 1,084 days of record, beside the picked gauge.')
    await after(1)
    expect(largeIn(widget).findAll('[data-part=ghost]')).toHaveLength(tides.WAVES.length)
  })

  test('lights a wave on every tile from its name on the large target', async () => {
    const widget = mount(ShortRecords, { attachTo: document.body })
    await harness.focusing('[data-part=name][data-entry=K1]')
    const faded = widget.findAll('[data-part=hit]').filter(hit => hit.classes('opacity-20'))
    expect(faded).toHaveLength((tides.WAVES.length - 1) * (records.GAUGES.length + 1))
  })

  test('folds what the page hands it shut as a table', () => {
    const widget = mount(ShortRecords, { slots: { default: () => h('table', 'Every value') } })
    expect(widget.get('details table').text()).toBe('Every value')
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(harness.overfineOn(mount(ShortRecords))).toStrictEqual([])
  })
})

describe('the gauge a reader points at', () => {
  test('lets its hits go once the pointer leaves', async () => {
    await harness.asking('reduce')
    const widget = mount(ShortRecords)
    await tileOf(widget, 'Port Clyde').trigger('pointerenter')
    expect(largeIn(widget).findAll('[data-part=ghost]')).toHaveLength(tides.WAVES.length)
    await tileOf(widget, 'Port Clyde').trigger('pointerleave')
    await after(PAUSES.reach)
    expect(largeIn(widget).findAll('[data-part=ghost]')).toStrictEqual([])
    expect(noteIn(widget)).toMatch(/^Point at a tile/u)
  })

  test('lays nothing beneath the hits of the gauge picked', async () => {
    const widget = mount(ShortRecords)
    await tileOf(widget, 'Fort Popham').trigger('pointerenter')
    await after(1)
    expect(largeIn(widget).findAll('[data-part=ghost]')).toStrictEqual([])
    expect(noteIn(widget)).toMatch(/^Point at a tile/u)
  })
})

describe('the motion of the short records figure', () => {
  test.override({ frame: 'clocked' })

  test('grows every record from the shortest to its own as it is mounted', async () => {
    const widget = mount(ShortRecords)
    const landed = landedIn(widget)
    await after(harness.FRAME * 2)
    expect(landedIn(widget)).not.toStrictEqual(landed)
    await after(1500)
    expect(landedIn(widget)).toStrictEqual(landed)
  })

  test('grows the record a reader presses from where the hits stand', async () => {
    const widget = mount(ShortRecords)
    await after(1500)
    const landed = landedIn(widget)
    await tileOf(widget, 'Port Clyde').trigger('click')
    expect(landedIn(widget)).toStrictEqual(landed)
    await after(1500)
    expect(landedIn(widget)).not.toStrictEqual(landed)
  })

  test('lands at once for a reader who prefers reduced motion', async () => {
    await harness.asking('reduce')
    const widget = mount(ShortRecords)
    const landed = landedIn(widget)
    await after(harness.FRAME * 2)
    expect(landedIn(widget)).toStrictEqual(landed)
    await tileOf(widget, 'Port Clyde').trigger('click')
    expect(landedIn(widget)).not.toStrictEqual(landed)
  })
})

describe('the layouts of the short records figure', () => {
  test('lists the hits under the target in a phone’s column, three tiles or four to a row', async () => {
    const resize = harness.resizing()
    const widget = mount(ShortRecords)
    await resize(390)
    expect(largeIn(widget).findAll('[data-part=name]')).toStrictEqual([])
    expect(wordsOf(widget, 'name')[0]).toMatch(/^M2/u)
    expect(widget.get('ul').attributes('style')).toContain('repeat(3')
    await resize(500)
    expect(widget.get('ul').attributes('style')).toContain('repeat(4')
  })

  test.for([
    [320, 282],
    [390, 352],
    [500, 352]
  ] as const)('sets its target in a phone’s column of %s pixels %s across', async ([width, across]) => {
    const resize = harness.resizing()
    const widget = mount(ShortRecords)
    await resize(width)
    expect(largeIn(widget).attributes('width')).toBe(String(across))
  })

  test.for([[624, 162, 5], [688, 226, 6]] as const)(
    'keeps its words beside a target narrowed to a tablet’s column of %s pixels',
    async ([width, radius, columns]) => {
      const resize = harness.resizing()
      const widget = mount(ShortRecords)
      await resize(width)
      expect(largeIn(widget).attributes('width')).toBe(String(220 + radius))
      expect(largeIn(widget).findAll('[data-part=name]')).toHaveLength(tides.WAVES.length)
      expect(widget.get('ul').attributes('style')).toContain(`repeat(${columns}`)
    }
  )

  test('sets its tiles beside the target in a desktop’s column, as many as fit', async () => {
    const resize = harness.resizing()
    const widget = mount(ShortRecords)
    await resize(1200)
    expect(widget.get('ul').attributes('style')).toContain('repeat(6')
    await resize(1700)
    expect(widget.get('ul').attributes('style')).toContain('repeat(10')
  })
})
