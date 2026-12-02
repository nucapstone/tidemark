// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as tides                            from '../../../../../docs/.vitepress/lib/shared/findings/tides.ts'
import { ShortRecords }                      from '../../../../../docs/.vitepress/theme/components/findings/short.tsx'
import { NAMED, tilesIn, wordsOf }           from '../../../common/findings/tides.ts'
import { optionsIn, pick, pickedIn, stepOn } from '../../../common/harness/controls.ts'
import { pointingAt, resizing, test }        from '../../../common/harness/mounting.ts'

describe('the short records figure', () => {
  test('names each constituent in its key with what raises it and its period', () => {
    expect(tilesIn(mount(ShortRecords))).toStrictEqual(NAMED)
  })

  test('opens on wave height in millimeters, a line for each constituent named at its end', () => {
    const widget = mount(ShortRecords)
    expect(pickedIn(widget).text()).toBe('Wave height')
    expect(widget.text()).toContain('Typical error (RMS), mm')
    expect(widget.findAll('[data-part=constituent]')).toHaveLength(tides.CONSTITUENTS.length)
    expect(wordsOf(widget, 'end').toSorted()).toStrictEqual([...tides.CONSTITUENTS])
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

  test('folds a row for each record length shut as a table', () => {
    expect(mount(ShortRecords).findAll('details tbody tr')).toHaveLength(tides.LENGTHS.length)
  })
})

describe('the short records readout', () => {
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
})

describe('the short records figure in a narrow column', () => {
  test('sets its title and the words under its axis on two lines in a narrow column', async () => {
    const resize = resizing()
    const widget = mount(ShortRecords)
    await resize(390)
    expect(wordsOf(widget, 'title')).toStrictEqual(['How far a short record’s fit', 'sits from NOAA’s'])
    expect(wordsOf(widget, 'across')).toStrictEqual(['record length, days', 'each tick a gauge'])
  })
})
