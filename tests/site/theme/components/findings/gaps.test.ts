// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as tides           from '../../../../../docs/.vitepress/lib/shared/findings/tides.ts'
import { GapMiss }          from '../../../../../docs/.vitepress/theme/components/findings/gaps.tsx'
import { wordsOf }          from '../../../common/findings/tides.ts'
import { stepOn }           from '../../../common/harness/controls.ts'
import { pointingAt, test } from '../../../common/harness/mounting.ts'

/**
 * The value each gridline of a figure's plot is labeled with, read from the
 * labels at the plot's left edge.
 */
const gridOf = (widget: VueWrapper): string[] =>
  widget.find('svg[role=slider]').findAll('text[text-anchor=end]:not([data-part])').map(label => label.text())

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
