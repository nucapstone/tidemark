// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as tides                          from '../../../../lib/shared/findings/tides.ts'
import { GapMiss, NoaaCheck, ShortRecords } from '../../../../theme/components/findings/tides.tsx'
import { optionsIn, pick, pickedIn, stepOn } from '../../../common/harness/controls.ts'
import { pointingAt, resizing, test }       from '../../../common/harness/mounting.ts'

/**
 * Each tile of a figure's key as a reader reads it, the name over the words
 * beneath it.
 */
const tilesIn = (widget: VueWrapper): string[][] =>
  widget.findAll('.tm-key-tile').map(tile => [tile.find('.tm-key-head').text(), tile.find('.tm-key-told').text()])

/**
 * Each tile a key naming every constituent sets, its name and what raises
 * it with its period.
 */
const NAMED = tides.CONSTITUENTS.map(name => [name, tides.describedOf(name)])

/**
 * The words a figure's drawing sets as the part `part`.
 */
const wordsOf = (widget: VueWrapper, part: string): string[] => widget.findAll(`[data-part=${part}]`).map(each => each.text())

/**
 * The value each gridline of a figure's plot is labeled with, read from the
 * labels at the plot's left edge.
 */
const gridOf = (widget: VueWrapper): string[] =>
  widget.find('svg[role=slider]').findAll('text[text-anchor=end]:not([data-part])').map(label => label.text())

describe('the short records figure', () => {
  test('names each constituent in its key with what raises it and its period', () => {
    expect(tilesIn(mount(ShortRecords))).toStrictEqual(NAMED)
  })

  test('opens on wave height in millimeters, a line for each constituent named at its end', () => {
    const widget = mount(ShortRecords)
    expect(pickedIn(widget).text()).toBe('Wave height')
    expect(widget.text()).toContain('Typical error (RMS), mm')
    expect(widget.findAll('[data-part=constituent]')).toHaveLength(tides.CONSTITUENTS.length)
    expect(wordsOf(widget, 'end').sort()).toStrictEqual([...tides.CONSTITUENTS])
    expect(widget.findAll('[data-part=gauge]')).toHaveLength(tides.LENGTHS.length)
  })

  test('draws the timing in degrees on a pick, moving each line and its axis', async () => {
    const widget = mount(ShortRecords)
    const before = widget.find('[data-part=constituent] circle').attributes('cy')
    await pick(optionsIn(widget)[1]!)
    expect(pickedIn(widget).text()).toBe('Timing')
    expect(widget.text()).toContain('Typical error (RMS), degrees')
    expect(widget.find('[data-part=constituent] circle').attributes('cy')).not.toBe(before)
    expect(widget.findAll('details tbody tr')[0]!.findAll('td').at(-1)!.text()).toBe(String(tides.LENGTHS[0]!.values[tides.CONSTITUENTS.at(-1)!]!.phase))
  })

  test('reads out the gauges and each departure at the length a reader steps to', async () => {
    const widget = mount(ShortRecords)
    await stepOn(widget.find('svg[role=slider]'), 'ArrowRight')
    const length = tides.LENGTHS[1]!
    expect(widget.find('[data-part=readout]').text()).toContain(`${length.days} days, ${length.gauges.join(' and ')}`)
    expect(widget.findAll('[data-part=guide]')).toHaveLength(1)
  })

  test('reads out the length nearest the pointer', async () => {
    const widget = mount(ShortRecords)
    const plot   = widget.find('svg[role=slider]')
    const last   = plot.findAll('[data-part=constituent] circle').at(tides.LENGTHS.length - 1)!
    await pointingAt(plot.element, [Number(last.attributes('cx')), Number(last.attributes('cy'))])
    expect(widget.find('[data-part=readout]').text()).toContain(`${tides.LENGTHS.at(-1)!.days.toLocaleString('en-US')} days`)
  })

  test('sets its title and the words under its axis on two lines in a narrow column', async () => {
    const resize = resizing()
    const widget = mount(ShortRecords)
    await resize(390)
    expect(wordsOf(widget, 'title')).toStrictEqual(['How far a short record’s fit', 'sits from NOAA’s'])
    expect(wordsOf(widget, 'across')).toStrictEqual(['record length, days', 'each tick a gauge'])
  })

  test('folds a row for each record length shut as a table', () => {
    expect(mount(ShortRecords).findAll('details tbody tr')).toHaveLength(tides.LENGTHS.length)
  })
})

describe('the gap figure', () => {
  test('draws the tide reading and the straight line, each named, on log gridlines', () => {
    const widget = mount(GapMiss)
    expect(widget.findAll('[data-part=reading]')).toHaveLength(2)
    expect(wordsOf(widget, 'end')).toStrictEqual(['Tide reading', 'Straight line'])
    expect(widget.findAll('[data-part=reading] circle')).toHaveLength(2 * tides.GAPS.length)
    expect(gridOf(widget)).toStrictEqual(['1', '2', '5', '10', '20', '50', '100', '200'])
  })

  test('reads out both misses at the gap a reader steps to', async () => {
    const widget = mount(GapMiss)
    await stepOn(widget.find('svg[role=slider]'), 'ArrowRight')
    const gap = tides.GAPS[1]!
    expect(widget.find('[data-part=readout]').text()).toBe(`1 h gap, ${gap.trials.toLocaleString('en-US')} stretches: tide reading ${gap.tide.toFixed(1)} cm, straight line ${gap.line.toFixed(1)} cm`)
  })

  test('reads out the gap nearest the pointer', async () => {
    const widget = mount(GapMiss)
    const plot   = widget.find('svg[role=slider]')
    const first  = plot.find('[data-part=reading] circle')
    await pointingAt(plot.element, [Number(first.attributes('cx')), Number(first.attributes('cy'))])
    expect(widget.find('[data-part=readout]').text()).toContain('30 min gap')
  })

  test('folds a row for each gap shut as a table', () => {
    expect(mount(GapMiss).findAll('details tbody tr')).toHaveLength(tides.GAPS.length)
  })
})

describe('the check against NOAA', () => {
  test('names each constituent in its key, as the short records figure does', () => {
    expect(tilesIn(mount(NoaaCheck))).toStrictEqual(NAMED)
  })

  test('sets one row for each station in each panel, a dot for each constituent', () => {
    const widget = mount(NoaaCheck)
    const panels = widget.findAll('svg[role=img]')
    expect(panels.map(panel => panel.attributes('aria-label'))).toStrictEqual(['The fit less NOAA, wave height', 'The fit less NOAA, timing'])
    for (const panel of panels) {
      expect(panel.findAll('[data-part=station]').map(row => row.find('text').text())).toStrictEqual([...tides.STATIONS])
      expect(panel.findAll('[data-part=station] circle')).toHaveLength(tides.CHECKED.length)
    }
    expect(widget.text()).toContain('Timing, fit less NOAA, degrees')
  })

  test('stacks its panels in a narrow column', async () => {
    const resize = resizing()
    const widget = mount(NoaaCheck)
    await resize(390)
    expect(widget.find('[data-visual=tide-check]').classes()).not.toContain('grid-cols-2')
  })

  test('folds a row for each station and constituent shut as a table', () => {
    expect(mount(NoaaCheck).findAll('details tbody tr')).toHaveLength(tides.CHECKED.length)
  })
})
