// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick }         from 'vue'

import * as jumps               from '../../../../../docs/.vitepress/lib/shared/findings/jumps.ts'
import { wide }                 from '../../../../../docs/.vitepress/theme/components/findings/jumpband.tsx'
import { ChangeJumps }          from '../../../../../docs/.vitepress/theme/components/findings/jumps.tsx'
import { STATION }              from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { resizing, test }       from '../../../common/harness/mounting.ts'
import { OTHER, headed, rowAt } from './jumps.shared.ts'

describe('the jump at each gauge', () => {
  test('draws a row for every gauge, every gauge together first, a hill for each change it measures', () => {
    const widget = mount(ChangeJumps)
    const rows   = widget.findAll('[data-part=row]')
    expect(rows).toHaveLength(jumps.ROWS.length)
    expect(rows[0]!.attributes('data-station')).toBeUndefined()
    expect(rows.map(row => row.findAll('rect[height="20"]').length)).toStrictEqual(jumps.ROWS.map(row => jumps.at(row.station).length))
  })

  test('names each row by the gauge its row writes and hides the chips and the band from that name', () => {
    const widget = mount(ChangeJumps)
    const marks  = widget.findAll('[data-part=row]')
    for (const [index, row] of jumps.ROWS.entries()) {
      const mark = marks[index]!
      expect(mark.attributes('aria-label')).toMatch(new RegExp(`^${RegExp.escape(row.name)} [^:]*: `, 'u'))
      expect(mark.findAll('text').filter(text => text.element.closest('[aria-hidden=true]') === null).map(text => text.text())).toStrictEqual([row.name])
    }
  })

  test('opens the band under the row of the gauge the page holds, and no other', () => {
    const widget = mount(ChangeJumps)
    const open   = widget.findAll('[data-part=row][aria-pressed=true]')
    expect(open).toHaveLength(1)
    expect(widget.text().match(/How far SWOT moved/gu)).toHaveLength(1)
    expect(widget.text()).toContain(headed(open[0]!.attributes('data-station')!))
  })
})

describe('the gauge a press or another figure picks', () => {
  test('opens the band of the gauge a press lands on and picks it for every figure', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    expect(STATION.value).toBe(OTHER)
    expect(widget.findAll('[data-part=row][aria-pressed=true]').map(row => row.attributes('data-station'))).toStrictEqual([OTHER])
    expect(widget.text()).toContain(headed(OTHER))
    expect(widget.text().match(/How far SWOT moved/gu)).toHaveLength(1)
  })

  test('opens the band of every gauge together without moving the page’s gauge', async () => {
    const widget = mount(ChangeJumps)
    const held   = STATION.value
    await widget.findAll('[data-part=row]')[0]!.trigger('keydown', { key: 'Enter' })
    expect(widget.text()).toContain(headed(jumps.ALL))
    expect(STATION.value).toBe(held)
  })

  test('shortens its title in a narrow column, where the whole one is cut off', async () => {
    const resize = resizing()
    const widget = mount(ChangeJumps)
    await resize(390)
    expect(widget.find('section p').text()).toBe('Jump by gauge')
    await resize(688)
    expect(widget.find('section p').text()).toBe('The jump at each gauge')
  })

  test('follows a gauge another figure picks', async () => {
    const widget  = mount(ChangeJumps)
    STATION.value = OTHER
    await nextTick()
    expect(widget.text()).toContain(headed(OTHER))
  })
})

describe('the band', () => {
  test('sets a bar and a whisker for each change of the gauge, its sides named', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    const band = widget.find('rect[height="14"]')
    expect(band.exists()).toBe(true)
    expect(widget.findAll('rect[height="14"]')).toHaveLength(jumps.at(OTHER).length)
    expect(widget.text()).toContain('How far SWOT moved')
    expect(widget.text()).toContain('lower after')
  })

  test('names the unit and how a size reads in its heading', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    const lines = widget.findAll('svg text').map(text => text.text()).join(' ')
    const days  = jumps.at(OTHER)[0]!.applied.days
    expect(lines).toContain(`In centimeters: SWOT less the gauge over the ${days} days after a change`)
    expect(lines).toContain('where the 95% interval stays clear of 0, the change moved it.')
  })

  test('sets the side labels on a row of their own in a narrow column', async () => {
    const resize = resizing()
    const widget = mount(ChangeJumps)
    await resize(390)
    await rowAt(widget, OTHER).trigger('click')
    const labels = widget.findAll('text').filter(text => ['← SWOT lower after', 'SWOT higher after →'].includes(text.text()))
    const lanes  = widget.findAll('rect[height="14"]').map(rect => Number(rect.attributes('y')))
    expect(labels.length).toBeGreaterThan(0)
    expect(Math.min(...labels.map(label => Number(label.attributes('y'))))).toBeGreaterThan(Math.max(...lanes))
  })

  test('rings the side labels', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    expect(widget.findAll('[data-part=ring]')).toHaveLength(1)
  })
})

describe('the band, its marks and words', () => {
  test('sets each bar from 0 to its jump, its whisker under the bar', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    const zero   = Number(widget.findAll('svg text').findLast(text => text.text() === '0')!.attributes('x'))
    const bars   = widget.findAll('rect[height="14"]').map(bar => bar.element)
    expect(bars.map(bar => {
      const from  = Number(bar.getAttribute('x'))
      const to    = from + Number(bar.getAttribute('width'))
      const under = Number(bar.previousElementSibling!.getAttribute('d')!.split(' ')[1])
      return [Math.min(Math.abs(from - zero), Math.abs(to - zero)) < 0.2, under > Number(bar.getAttribute('y')) + 14]
    })).toStrictEqual(bars.map(() => [true, true]))
  })

  test('reads a move only where the 95% interval stays clear of 0', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, 'NWLON_8411060').trigger('click')
    const reads  = widget.findAll('svg text').map(text => text.text()).filter(text => /^No clear move$|cm (?:higher|lower) after$/u.test(text))
    expect(reads).toStrictEqual(['4.8 cm higher after', 'No clear move', 'No clear move'])
  })

  test('names both sides of the axis in a narrow column', async () => {
    const resize = resizing()
    const widget = mount(ChangeJumps)
    await resize(390)
    await rowAt(widget, OTHER).trigger('click')
    const sides  = widget.findAll('text').map(text => text.text()).join(' ')
    expect([/← .*lower/u, /higher.* →/u].map(side => side.test(sides))).toStrictEqual([true, true])
  })
})

describe('the band, its axis sides', () => {
  test.for(jumps.ROWS.map(row => row.station).filter(station => station !== jumps.ALL))('keeps each side of the axis inside the band and on its own side of 0 at %s', async station => {
    const resize = resizing()
    const widget = mount(ChangeJumps)
    await resize(390)
    await rowAt(widget, station).trigger('click')
    const width  = Number(widget.find('svg[role=group]').attributes('width'))
    const zero   = Number(widget.findAll('svg text').findLast(text => text.text() === '0')!.attributes('x'))
    const labels = widget.findAll('text')
    const lower  = labels.filter(text => text.text().startsWith('←')).map(text => [Number(text.attributes('x')) - wide(text.text()), zero - Number(text.attributes('x'))])
    const higher = labels.filter(text => text.text().endsWith('→')).map(text => [width - Number(text.attributes('x')) - wide(text.text()), Number(text.attributes('x')) - zero])
    const spans  = [...lower, ...higher]
    expect(spans.flat().filter(room => room < 0)).toStrictEqual([])
  })

  test('names only the side of the axis its scale holds', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, 'Hohonu_tide_Bath_ME').trigger('click')
    const sides  = widget.findAll('text').map(text => text.text())
    expect([/^← .*lower/u, /higher.* →$/u].map(side => sides.some(text => side.test(text)))).toStrictEqual([true, false])
  })

})

describe('the band at each width', () => {
  test('sets each change’s dates and interval beside its lane only where the column is wide', async () => {
    const resize = resizing()
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    const whens  = jumps.CAUSES.map(cause => cause.when)
    const shown  = (): string[] => whens.filter(when => widget.findAll('text').some(text => text.text() === when))
    await resize(688)
    expect(shown()).toStrictEqual([])
    await resize(1100)
    expect(shown().length).toBeGreaterThan(0)
    expect(widget.findAll('text').some(text => text.text().startsWith('Interval '))).toBe(true)
    await resize(390)
    expect(shown()).toStrictEqual([])
  })
})

describe('the band, reading the axis', () => {
  test('reads the value and side the pointer stands on, and rests on a hint', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    const axis = widget.find('g[aria-label^="The axis at"]')
    expect(axis.find('text[aria-live=polite]').text()).toMatch(/^Point/u)
    await axis.trigger('focus')
    await axis.trigger('keydown', { key: 'End' })
    expect(axis.find('text[aria-live=polite]').text()).toMatch(/^\+.*: SWOT higher after$/u)
    await axis.trigger('keydown', { key: 'Home' })
    expect(axis.find('text[aria-live=polite]').text()).toMatch(/^\u2212.*: SWOT lower after$/u)
    await axis.trigger('blur')
    expect(axis.find('text[aria-live=polite]').text()).toMatch(/^Point/u)
  })

  test('steps the reading with the arrow keys and leaves it on any other key', async () => {
    const widget = mount(ChangeJumps)
    await rowAt(widget, OTHER).trigger('click')
    const axis = widget.find('g[aria-label^="The axis at"]')
    const said = (): string => axis.find('text[aria-live=polite]').text()
    await axis.trigger('focus')
    const start = said()
    await axis.trigger('keydown', { key: 'a' })
    expect(said()).toBe(start)
    await axis.trigger('keydown', { key: 'ArrowRight' })
    const right = said()
    expect(right).not.toBe(start)
    await axis.trigger('keydown', { key: 'ArrowLeft' })
    await axis.trigger('keydown', { key: 'ArrowLeft' })
    expect(said()).not.toBe(right)
  })

  test('reads where a mouse points on the axis and lets go when it leaves, a finger holding its reading', async () => {
    const widget = mount(ChangeJumps, { attachTo: document.body })
    await rowAt(widget, OTHER).trigger('click')
    const axis = widget.find('g[aria-label^="The axis at"]')
    const said = (): string => axis.find('text[aria-live=polite]').text()
    const box  = { left: 0, width: 400 } as DOMRect
    vi.spyOn(axis.element.closest('svg')!, 'getBoundingClientRect').mockReturnValue(box)
    await axis.trigger('pointermove', { clientX: 120 })
    const first = said()
    expect(first).not.toMatch(/^Point/u)
    await axis.trigger('pointerdown', { clientX: 300 })
    expect(said()).not.toBe(first)
    await axis.trigger('pointerleave', { pointerType: 'touch' })
    expect(said()).not.toMatch(/^Point/u)
    await axis.trigger('pointerleave', { pointerType: 'mouse' })
    expect(said()).toMatch(/^Point/u)
  })
})
