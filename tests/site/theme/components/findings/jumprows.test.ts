// @vitest-environment happy-dom
import { mount }                 from '@vue/test-utils'
import { describe, expect, vi }  from 'vitest'
import { nextTick }              from 'vue'

import * as jumps                from '../../../../../docs/.vitepress/lib/shared/findings/jumps.ts'
import { HUE }                   from '../../../../../docs/.vitepress/theme/components/findings/jumpband.tsx'
import { ChangeJumps }           from '../../../../../docs/.vitepress/theme/components/findings/jumps.tsx'
import { STATION }               from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { after, frames, test }   from '../../../common/harness/mounting.ts'
import { OTHER, away, rowAt }    from './jumps.shared.ts'

describe('the hills and the key', () => {
  test('keeps the change the key points at at full strength', async () => {
    const widget = mount(ChangeJumps)
    await widget.findAll('[role=listitem]')[1]!.trigger('pointerenter')
    const hills  = widget.findAll('[data-part=row] path[fill^="color-mix"]')
      .map(hill => [hill.attributes('fill')!.includes(HUE.l2), hill.element.parentElement!.getAttribute('style')!.startsWith('opacity: var(--tm-opacity-100);')])
    expect(hills.some(([lit]) => lit)).toBe(true)
    expect(hills.map(([lit, full]) => lit === full)).toStrictEqual(hills.map(() => true))
  })

  test('fills a hill solid only where its interval stays clear of 0', () => {
    const rows = mount(ChangeJumps).findAll('[data-part=row]')
    const solid = rows.map(row => row.findAll('path[fill^="color-mix"]').filter(hill => Number(/ (\d+)%, transparent\)$/u.exec(hill.attributes('fill')!)![1]) > 70).length)
    expect(solid).toStrictEqual(jumps.ROWS.map(row => jumps.at(row.station).filter(jumps.clear).length))
  })

  test('keeps a hill pale while its row is pointed at where its interval crosses 0', async () => {
    const widget = mount(ChangeJumps)
    const fills  = (): number[] => widget.findAll('[data-part=row] path[fill^="color-mix"]').map(hill => Number(/ (\d+)%, transparent\)$/u.exec(hill.attributes('fill')!)![1]))
    const before = fills()
    await rowAt(widget, OTHER).trigger('pointerenter')
    expect(fills().filter(share => share < 70)).toHaveLength(before.filter(share => share < 70).length)
  })

  test('says in each row’s name why each Expert dot is pale or solid', () => {
    const widget = mount(ChangeJumps)
    const expert = jumps.ROWS.flatMap(row => jumps.at(row.station).filter(cell => cell.cause === 'expert'))
    const labels = widget.findAll('[data-part=row]').map(row => row.attributes('aria-label')!)
    expect(widget.findAll('title')).toHaveLength(0)
    expect([...labels.join(' ').matchAll(/so the dot is pale/gu)]).toHaveLength(expert.filter(cell => !jumps.clear(cell)).length)
    expect([...labels.join(' ').matchAll(/so the dot is solid/gu)]).toHaveLength(expert.filter(cell => jumps.clear(cell)).length)
  })

  test('draws a hill in each row for each change it measures', () => {
    const rows = mount(ChangeJumps).findAll('[data-part=row]')
    expect(rows.map(row => row.findAll('path[fill^="color-mix"]').length)).toStrictEqual(jumps.ROWS.map(row => jumps.at(row.station).length))
  })

  test('fades the other changes while the key points at one', async () => {
    const widget = mount(ChangeJumps)
    await widget.findAll('[role=listitem]')[1]!.trigger('pointerenter')
    expect(widget.findAll('[data-part=row] g').some(part => part.attributes('style')?.includes('opacity: 0.2'))).toBe(true)
  })
})

describe('the key', () => {
  test('fades every change but the one it points at', async () => {
    const widget = mount(ChangeJumps)
    const entry  = widget.findAll('[role=listitem]')[1]!
    await entry.trigger('pointerenter')
    expect(entry.attributes('data-lit')).toBe('true')
    await entry.trigger('pointerleave')
    expect(entry.attributes('data-lit')).toBe('false')
  })
})

describe('the table', () => {
  test('folds every jump of every product shut', () => {
    const keys = new Set(jumps.JUMPS.map(jump => `${jump.level} ${jump.file} ${jump.change} ${jump.station}`))
    expect(mount(ChangeJumps).findAll('details tbody tr')).toHaveLength(keys.size)
  })
})

describe('the pointer and the focus on the rows and the key', () => {
  test('lights a change while its key entry holds the focus, and lets it go on blur', async () => {
    const widget = mount(ChangeJumps)
    const entry  = widget.findAll('[role=listitem]')[1]!
    await entry.trigger('focus')
    expect(entry.attributes('data-lit')).toBe('true')
    await entry.trigger('blur')
    expect(entry.attributes('data-lit')).toBe('false')
  })

  test('hovers a row for a mouse a beat after it leaves, and never for a finger', async () => {
    const widget = mount(ChangeJumps)
    const rest   = rowAt(widget, away(widget)).html()
    await rowAt(widget, away(widget)).trigger('pointerenter', { pointerType: 'touch' })
    expect(rowAt(widget, away(widget)).html()).toBe(rest)
    await rowAt(widget, away(widget)).trigger('pointerenter', { pointerType: 'mouse' })
    expect(rowAt(widget, away(widget)).html()).not.toBe(rest)
    await rowAt(widget, away(widget)).trigger('pointerleave', { pointerType: 'touch' })
    await after(90)
    expect(rowAt(widget, away(widget)).html()).not.toBe(rest)
    await rowAt(widget, away(widget)).trigger('pointerleave', { pointerType: 'mouse' })
    await after(90)
    expect(rowAt(widget, away(widget)).html()).toBe(rest)
  })

  test('hovers the row a keyboard focus reaches, and none a pointer focuses', async () => {
    const widget = mount(ChangeJumps)
    const rest   = rowAt(widget, away(widget)).html()
    const matches = vi.spyOn(rowAt(widget, away(widget)).element, 'matches').mockReturnValue(false)
    await rowAt(widget, away(widget)).trigger('focus')
    expect(rowAt(widget, away(widget)).html()).toBe(rest)
    matches.mockReturnValue(true)
    await rowAt(widget, away(widget)).trigger('focus')
    expect(rowAt(widget, away(widget)).html()).not.toBe(rest)
    await rowAt(widget, away(widget)).trigger('blur')
    expect(rowAt(widget, away(widget)).html()).toBe(rest)
  })
})

describe('the pointer and the focus on the page and the scroll', () => {
  test('opens a first gauge where the page holds none of the rows, and keeps its row where the page picks none of them', async () => {
    STATION.value = 'not a gauge'
    const widget = mount(ChangeJumps)
    const opened = widget.get('[data-part=row][aria-pressed=true]').attributes('data-station')
    expect(opened).toBeDefined()
    STATION.value = 'another that is not a gauge'
    await nextTick()
    expect(widget.get('[data-part=row][aria-pressed=true]').attributes('data-station')).toBe(opened)
  })

  test('stops holding a pressed row once its band has settled, once it left the page, or where it never moved', async () => {
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const widget = mount(ChangeJumps, { attachTo: document.body })
    await widget.findAll('[data-part=row]')[0]!.trigger('click')
    const last = widget.findAll('[data-part=row]').at(-1)!
    vi.spyOn(last.get('rect').element, 'getBoundingClientRect').mockReturnValue({ top: 100 } as DOMRect)
    await last.trigger('click')
    frames(0.1)
    expect(scroll).not.toHaveBeenCalled()
    await after(500)
    frames(0.1)
    const asked = vi.mocked(requestAnimationFrame).mock.calls.length
    frames(0.1)
    expect(vi.mocked(requestAnimationFrame).mock.calls.length).toBe(asked)
    await widget.findAll('[data-part=row]')[0]!.trigger('click')
    await last.trigger('click')
    widget.unmount()
    frames(0.1)
    expect(scroll).not.toHaveBeenCalled()
  })

  test('holds a pressed row under the pointer while the band above it closes', async () => {
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const widget = mount(ChangeJumps, { attachTo: document.body })
    await widget.findAll('[data-part=row]')[0]!.trigger('click')
    const last = widget.findAll('[data-part=row]').at(-1)!
    let top = 100
    vi.spyOn(last.get('rect').element, 'getBoundingClientRect').mockImplementation(() => ({ top: top += 40 }) as DOMRect)
    await last.trigger('click')
    frames(0.1)
    expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', top: expect.any(Number) })
  })
})
