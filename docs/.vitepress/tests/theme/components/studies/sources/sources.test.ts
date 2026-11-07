// @vitest-environment happy-dom
import { DOMWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h, nextTick }   from 'vue'

import { SHAPES }      from '../../../../../theme/components/studies/sources/shapes.ts'
import { FourSources } from '../../../../../theme/components/studies/sources/sources.tsx'
import { Equation }    from '../../../../../theme/components/studies/sources/terms.tsx'
import { test }        from '../../../../common/harness/mounting.ts'

const NAMES = ['Water moving', 'The satellite', 'The gauge', 'The sensor height']

/**
 * The section's table of the four sources, each cell naming its row, an anchor
 * in the first cell of each row.
 */
const TABLE = [
  '<thead><tr><th></th><th>Source</th><th>Shows</th><th>Handles</th><th>Studies</th></tr></thead><tbody>',
  ...NAMES.map((name, at) => `<tr><td>${at + 1}</td><td><a id="r${at}">${name}</a></td><td>shows ${at}</td><td>handles ${at}</td><td>studies ${at}</td></tr>`),
  '</tbody>'
].join('')

/**
 * The faders over the section's words, its table between what stands before it
 * and after it.
 */
function shown() {
  return mount(FourSources, {
    attachTo : document.body,
    slots    : { default: () => [h('p', 'before'), h('table', { innerHTML: TABLE }), h('p', 'after')] }
  })
}

describe('the four faders', () => {
  test('name each source on its tab from the page’s table, the water held at first', async () => {
    const widget = shown()
    await nextTick()
    const tabs   = widget.findAll('button')
    expect([tabs.map(tab => tab.text()), tabs.map(tab => tab.attributes('aria-pressed'))])
      .toStrictEqual([NAMES, ['false', 'false', 'false', 'true']])
  })

  test('hold the source whose tab is pressed, setting its words on the card', async () => {
    const widget = shown()
    await widget.findAll('button')[2]!.trigger('click')
    expect([widget.findAll('button')[2]!.attributes('aria-pressed'), widget.text()]).toStrictEqual(['true', expect.stringContaining('handles 2')])
  })

  test('copy the table’s cells onto the card without the ids the table keeps', () => {
    const widget = shown()
    expect(widget.findAll('figure [id^="r"]')).toHaveLength(0)
  })

  test('raise a source as its knob moves, holding it and drawing its share on the chart', async () => {
    const widget = shown()
    const lines  = widget.findAll('svg.tr path').length
    await widget.findAll('[role=slider]')[1]!.trigger('keydown', { key: 'End' })
    expect([widget.findAll('button')[1]!.attributes('aria-pressed'), widget.findAll('svg.tr path').length]).toStrictEqual(['true', lines + 1])
  })

  test('raise a source to where a pointer presses its track', async () => {
    const widget = shown()
    const track  = widget.findAll('[role=slider]')[0]!.element.parentElement!
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 40))
    track.setPointerCapture = () => null
    await new DOMWrapper(track).trigger('pointerdown', { button: 0, clientX: 100, pointerId: 1 })
    expect(widget.findAll('[role=slider]')[0]!.attributes('aria-valuetext')).toBe('50 percent of its share')
  })
})

describe('the faders in their section', () => {
  test('stand between the section’s words, with the table folded shut beneath them', () => {
    const widget = shown()
    const placed = [...widget.element.children].map(child => child.tagName)
    expect([placed, widget.find('details.tm-values:not([open]) table').exists()])
      .toStrictEqual([['P', 'FIGURE', 'DETAILS', 'P'], true])
  })

  test('keep the note that the drawing is illustrative, not measured', () => {
    expect(shown().find('figure').text()).toContain('Illustrative, not measured.')
  })

  test('draw nothing on the card on a page carrying no table', () => {
    const widget = mount(FourSources, { attachTo: document.body })
    expect(widget.findAll('button').map(tab => tab.text())).toStrictEqual(['', '', '', ''])
    expect(widget.find('details').exists()).toBe(false)
  })
})

describe('the chart beneath the faders', () => {
  test('lays the sum flat on the line of no difference with every fader down', async () => {
    const widget = shown()
    await widget.findAll('[role=slider]')[3]!.trigger('keydown', { key: 'Home' })
    const heights = widget.find('svg.tr path.stroke-2\\.5').attributes('d')!.match(/-?[\d.]+/gu)!.filter((_, at) => at % 2 === 1)
    expect(new Set(heights)).toStrictEqual(new Set(['100']))
  })

  test('holds the sensor height’s share at one size across every sample', () => {
    expect(new Set(SHAPES.height)).toStrictEqual(new Set([0.85]))
  })
})

describe('the equation the faders light', () => {
  test('sets every letter in full where none is lit, centered', () => {
    const widget = mount(Equation)
    expect([widget.findAll('.opacity-45'), widget.classes('justify-center')]).toStrictEqual([[], true])
  })

  test('sets back every letter but those lit, from the column’s left edge', () => {
    const widget = mount(Equation, { props: { lit: ['d'], start: true } })
    expect([widget.findAll('.opacity-45').length, widget.classes('justify-start')]).toStrictEqual([4, true])
  })
})
