// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { type VNode, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'

import { opening }     from '../../../../../theme/components/openings/openings.tsx'
import { SHAPES }      from '../../../../../theme/components/studies/sources/shapes.ts'
import { FourSources } from '../../../../../theme/components/studies/sources/sources.tsx'
import { tableOf }     from '../../../../../theme/components/studies/sources/table.ts'
import { Equation }    from '../../../../../theme/components/studies/sources/terms.tsx'
import { test }        from '../../../../common/harness/mounting.ts'

const NAMES = ['Water moving', 'The satellite', 'The gauge', 'The sensor height']

/**
 * The section's table of the four sources, each cell naming its row, its name
 * linking a page and an anchor in the last cell of each row.
 */
const table = (): VNode => h('table', [
  h('thead', [h('tr', ['', 'Source', 'Shows', 'Handles', 'Studies'].map(head => h('th', [h('strong', head)])))]),
  h('tbody', NAMES.map((name, at) => h('tr', [
    h('td', `${at + 1}`),
    h('td', [h('a', { href: `./page-${at}` }, name)]),
    h('td', `shows ${at}`),
    h('td', `handles ${at}`),
    h('td', [h('a', { id: `r${at}` }, `studies ${at}`)])
  ])))
])

/**
 * The section's words, its table between what stands before it and after it.
 */
const words = (): VNode[] => [h('p', 'before'), table(), h('p', 'after')]

/**
 * The faders over the section's words, its table between what stands before it
 * and after it.
 */
function shown() {
  return mount(FourSources, {
    attachTo : document.body,
    slots    : { default: words }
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

describe('what the faders read from their table', () => {
  test('copy the table’s cells onto the card without the ids the table keeps', async () => {
    const widget = shown()
    await nextTick()
    expect([widget.find('figure').text(), widget.findAll('figure [id^="r"]')]).toStrictEqual([expect.stringContaining('studies 3'), []])
  })

  test('read the table of their own section, past one standing before it on the page', async () => {
    document.body.innerHTML = '<table><tbody><tr><td>0</td><td>Another</td></tr></tbody></table>'
    const widget = shown()
    await nextTick()
    expect(widget.findAll('button').map(tab => tab.text())).toStrictEqual(NAMES)
  })

  test('link the page of the source held from the card, with the table folded shut', () => {
    const links = shown().findAll('figure .tm-stack-now a').map(link => link.attributes('href'))
    expect(links).toContain('./page-3')
  })

  test('name the tabs and set every card at the server, with each id left to the table', async () => {
    const page = await renderToString(h(FourSources, null, { default: words }))
    expect([NAMES.map(name => page.includes(`>${name}</button>`)), page.match(/shows \d/gu), page.match(/ id="r\d"/gu)]).toStrictEqual([
      [true, true, true, true],
      ['shows 0', 'shows 1', 'shows 2', 'shows 3', 'shows 0', 'shows 1', 'shows 2', 'shows 3'],
      [' id="r0"', ' id="r1"', ' id="r2"', ' id="r3"']
    ])
  })

  test('name a tab through a component standing in its cell', () => {
    const inCell = h({ render: () => h('span') }, null, { default: () => [h('i', 'Marked word')] })
    const read   = tableOf(h('table', [h('tbody', [h('tr', [h('td', '1'), h('td', [inCell]), h('td'), h('td'), h('td')])])]))
    expect(read.rows[0]!.name).toBe('Marked word')
  })
})

describe('the faders in their section', () => {
  test('stand between the section’s words, with the table folded shut beneath them', () => {
    const widget = shown()
    const placed = [...widget.element.children].map(child => child.tagName)
    expect([placed, widget.find('details.tm-values:not([open]) table').exists()])
      .toStrictEqual([['P', 'FIGURE', 'DETAILS', 'P'], true])
  })

  test('take their section’s words through the opening a page names', async () => {
    const opened = mount({ render: () => opening('four-sources', { words: () => [h('table')] }) })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(opened.find('details.tm-values table').exists()).toBe(true)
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
