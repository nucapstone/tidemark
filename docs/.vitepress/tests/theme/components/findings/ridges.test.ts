// @vitest-environment happy-dom
import { PAUSES }                 from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h }                      from 'vue'

import * as ridges  from '../../../../lib/shared/findings/ridges.ts'
import { Ridges }   from '../../../../theme/components/findings/ridges.tsx'
import * as harness from '../../../common/harness/mounting.ts'

const { after, test } = harness

const FIRST = ridges.GROUPS[0]!.gauges[0]!

const rowsOf = (widget: VueWrapper) => widget.findAll('[data-gauge]')

const rowOf = (widget: VueWrapper, gauge: ridges.Ridge) => widget.get(`[data-gauge=${gauge.station}]`)

const barOf = (widget: VueWrapper) => widget.get('[data-header]')

const groupsIn = (widget: VueWrapper) => widget.findAll('[data-group]')

describe('the ridges figure', () => {
  test('sets a ridge for every gauge in three groups, each row read out in words', () => {
    const widget = mount(Ridges, { attachTo: document.body })
    expect(groupsIn(widget).map(group => [group.attributes('data-group'), group.findAll('[data-gauge]').length]))
      .toStrictEqual([['anchors', 6], ['targets', 13], ['far', 4]])
    expect(rowsOf(widget).map(row => row.attributes('aria-label'))).toStrictEqual(
      ridges.GROUPS.flatMap(group => group.gauges.map(ridges.said))
    )
  })

  test('heads each group with its count and its scale, the far four on a scale of their own', () => {
    const heads = mount(Ridges).findAll('[data-group]').map(group => group.text().replaceAll(' ', ' '))
    expect(heads[0]).toContain('Anchors6 gauges · −30 to +40 cm')
    expect(heads[2]).toContain('Targets far below zero4 gauges · own scale −440 to −10 cm')
  })

  test('draws each ridge’s bias as a tick and its two figures as chips beside it', () => {
    const widget = mount(Ridges)
    expect(widget.findAll('[data-part=front]')).toHaveLength(ridges.RIDGES.length)
    expect(widget.text()).toContain(ridges.bare(FIRST.bias))
    expect(widget.text()).toContain(`±${ridges.plain(FIRST.deviation)}`)
  })

  test('holds the table of every value folded beneath its drawing', () => {
    const widget = mount(Ridges, { slots: { default: () => h('p', 'The statistics at each anchor') } })
    expect(widget.text()).toContain('The statistics at each anchor')
  })
})

describe('the bar over the groups', () => {
  test('opens on the sentence telling a reader how to reach a gauge, with no key shown', () => {
    const widget = mount(Ridges)
    expect(barOf(widget).text()).toContain('Point at a gauge, tap it, or tab to it')
    expect(widget.find('[aria-label=Key]').exists()).toBe(false)
  })

  test('sets the figures of the gauge a pointer reaches and lets them go a beat after it leaves', async () => {
    const widget = mount(Ridges, { attachTo: document.body })
    await rowOf(widget, FIRST).trigger('pointerenter', { pointerType: 'mouse' })
    expect(barOf(widget).text()).toContain(FIRST.short)
    expect(barOf(widget).text()).toContain(`Passes ${FIRST.passes}`)
    expect(barOf(widget).text()).toContain(`Screened ${FIRST.screened}`)
    await rowOf(widget, FIRST).trigger('pointerleave', { pointerType: 'mouse' })
    await after(PAUSES.reach)
    expect(barOf(widget).find('[aria-hidden=true]').exists()).toBe(true)
  })

  test('ignores a finger passing over a row, which a press picks instead', async () => {
    const widget = mount(Ridges, { attachTo: document.body })
    await rowOf(widget, FIRST).trigger('pointerenter', { pointerType: 'touch' })
    expect(rowOf(widget, FIRST).attributes('aria-pressed')).toBe('false')
    await rowOf(widget, FIRST).trigger('click')
    expect(rowOf(widget, FIRST).attributes('aria-pressed')).toBe('true')
    await rowOf(widget, FIRST).trigger('click')
    expect(rowOf(widget, FIRST).attributes('aria-pressed')).toBe('false')
  })

  test('picks a row with Enter or Space and clears the pick on Escape', async () => {
    const widget = mount(Ridges, { attachTo: document.body })
    await rowOf(widget, FIRST).trigger('keydown', { key: 'Enter' })
    expect(rowOf(widget, FIRST).attributes('aria-pressed')).toBe('true')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await widget.vm.$nextTick()
    expect(rowOf(widget, FIRST).attributes('aria-pressed')).toBe('false')
  })

})

describe('the pick', () => {
  test('clears the pick on a press outside every row and the bar', async () => {
    const widget = mount(Ridges, { attachTo: document.body })
    await rowOf(widget, FIRST).trigger('click')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await widget.vm.$nextTick()
    expect(rowOf(widget, FIRST).attributes('aria-pressed')).toBe('false')
  })

})

describe('the key and the phone column', () => {
  test('opens and closes the key on its press, each mark named in words', async () => {
    const widget = mount(Ridges)
    const press  = widget.get('button[aria-expanded]')
    expect(press.text()).toBe('Key')
    await press.trigger('click')
    expect(press.attributes('aria-expanded')).toBe('true')
    expect(press.text()).toBe('Hide key')
    const key = widget.get('[aria-label=Key]').text()
    for (const words of ['Every pass', 'Middle half', 'Bias', 'Within 5 cm', '5 to 10 cm', 'Past 10 cm', 'Left: bias below zero']) {
      expect(key).toContain(words)
    }
    await press.trigger('click')
    expect(widget.find('[aria-label=Key]').exists()).toBe(false)
  })

  test('stacks its names and the key’s marks on a phone’s column', async () => {
    const resize = harness.resizing()
    const widget = mount(Ridges)
    await resize(342)
    expect(widget.findAll('[data-group] [aria-hidden=true] span').map(span => span.text())).toContain('±SD')
    await widget.get('button[aria-expanded]').trigger('click')
    expect(widget.get('[aria-label=Key]').classes()).toContain('grid')
  })
})
