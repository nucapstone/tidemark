// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }                 from 'vitest'
import { nextTick }                             from 'vue'

import * as gauges               from '../../../../lib/shared/findings/gauges.ts'
import * as found                from '../../../../lib/shared/findings/traces.ts'
import { PageFilter }            from '../../../../theme/components/findings/filter.tsx'
import { PASS, STATION }         from '../../../../theme/components/findings/page.ts'
import { test }                  from '../../../common/findings/page.ts'
import { asking, facing }       from '../../../common/harness/mounting.ts'

/**
 * Mounts the filter on the page with its faces loaded, so focus can land in
 * it.
 */
function mounted(): VueWrapper {
  void facing()
  return mount(PageFilter, { attachTo: document.body })
}

/**
 * Reads whether the filter's card stands open.
 */
const openIn = (widget: VueWrapper): boolean => {
  const card = widget.get('[data-filter=card]').element as HTMLElement
  return card.style.visibility === 'visible' && !widget.get('[data-filter=key]').attributes().inert
}

/**
 * Presses the key and waits for the card's motion to end.
 */
async function opening(widget: VueWrapper): Promise<void> {
  await widget.get('[data-filter=key] button').trigger('click')
  await flushPromises()
}

/**
 * Reads the reset's disabled state.
 */
const resetIn = (widget: VueWrapper): string | undefined =>
  widget.get('[data-filter=reset]').attributes('aria-disabled')

describe('the page filter opening', () => {
  test('opens from the key, takes the focus, and shuts on Escape, handing the focus back', async () => {
    const widget = mounted()
    expect(openIn(widget)).toBe(false)
    await opening(widget)
    expect(openIn(widget)).toBe(true)
    expect(document.activeElement).toBe(widget.get('[role=dialog]').element)
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    await flushPromises()
    expect(openIn(widget)).toBe(false)
    expect(document.activeElement).toBe(widget.get('[data-filter=key] button').element)
  })

  test('names the key with the gauge and the day it shows', () => {
    const button = mounted().get('[data-filter=key] button')
    const shown  = [...button.findAll('.font-title, .tabular-nums')].map(part => part.text())
    expect(button.attributes('aria-label')).toMatch(new RegExp(`^${shown.join(', ')}, Filter: `, 'u'))
  })

  test('opens at once under reduced motion', async () => {
    await asking('reduce')
    const widget = mounted()
    await opening(widget)
    expect(openIn(widget)).toBe(true)
  })

  test('sizes the key’s words again once the faces load', async () => {
    const loads = facing('loading')
    const widget = mount(PageFilter, { attachTo: document.body })
    await loads
    expect((widget.get('[data-pass]').element as HTMLElement).dataset.whole).toMatch(/\|loading$/u)
  })

  test.for(['[aria-label="Close the filters"]', '[data-filter=backdrop]'])('shuts from %s', async shut => {
    const widget = mounted()
    await opening(widget)
    await widget.get(shut).trigger('click')
    await flushPromises()
    expect(openIn(widget)).toBe(false)
  })
})

describe('the page filter motion', () => {
  test('moves the focus into the card only once its motion ends', async () => {
    const ended = Promise.withResolvers<void>()
    const motion = { finished: ended.promise } as unknown as Animation
    vi.spyOn(HTMLElement.prototype, 'getAnimations').mockReturnValue([motion])
    const widget = mounted()
    await opening(widget)
    const dialog = widget.get('[role=dialog]').element
    expect(document.activeElement).not.toBe(dialog)
    ended.resolve()
    await flushPromises()
    expect(document.activeElement).toBe(dialog)
  })

  test('keeps the focus on the key where a close lands mid-open and settles first', async () => {
    const [opened, closed] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
    vi.spyOn(HTMLElement.prototype, 'getAnimations')
      .mockReturnValueOnce([{ finished: opened.promise } as unknown as Animation])
      .mockReturnValueOnce([{ finished: closed.promise } as unknown as Animation])
    const widget = mounted()
    await opening(widget)
    await widget.get('[aria-label="Close the filters"]').trigger('click')
    await flushPromises()
    closed.resolve()
    await flushPromises()
    opened.resolve()
    await flushPromises()
    expect(openIn(widget)).toBe(false)
    expect(document.activeElement).toBe(widget.get('[data-filter=key] button').element)
  })
})

describe('the page filter picking', () => {
  test('picks the gauge to the east with the arrow key', async () => {
    const widget = mounted()
    await opening(widget)
    const place = gauges.TRACED.findIndex(one => one.station === found.OPENS_AT)
    const east  = gauges.TRACED[Math.min(gauges.TRACED.length - 1, place + 1)]!
    const west  = gauges.TRACED[Math.max(0, place - 1)]!
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
    expect(STATION.value).toBe(east.station)
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowLeft' })
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowLeft' })
    expect(STATION.value).toBe(west.station)
  })

})

describe('the page filter calendar', () => {
  test('picks the gauge’s first pass where a press lands at the span strip’s west end', async () => {
    const widget = mounted()
    await opening(widget)
    await widget.get('[data-month] svg[role=group]').trigger('pointerdown', { clientX: 0 })
    const first = gauges.tracedOf(STATION.value).passes
      .toSorted((a, b) => a.time.localeCompare(b.time))[0]!
    expect(PASS.value).toBe(found.keyOf(first))
  })

  test('picks the pass a day holds', async () => {
    const widget = mounted()
    await opening(widget)
    const day   = widget.findAll('button[data-day][aria-pressed=false]')[0]!
    const trace = gauges.tracedOf(STATION.value).passes
      .find(one => one.time.startsWith(day.attributes('data-day')!))!
    await day.trigger('click')
    expect(PASS.value).toBe(found.keyOf(trace))
    expect(widget.get('button[data-day][aria-pressed=true]').attributes('data-day'))
      .toBe(day.attributes('data-day'))
  })

  test('turns the month to the pass the page picks', async () => {
    const widget = mounted()
    await opening(widget)
    const trace  = gauges.tracedOf(STATION.value).passes
      .find(one => one.time.slice(0, 7) !== found.OPENS.time.slice(0, 7))!
    PASS.value = found.keyOf(trace)
    await flushPromises()
    expect(widget.find(`button[data-day="${found.dayOf(trace)}"][aria-pressed=true]`).exists()).toBe(true)
  })

})

describe('the page filter reset', () => {
  test('keeps its reset disabled at the pair the page opens on, and resets to it', async () => {
    const widget = mounted()
    expect(resetIn(widget)).toBe('true')
    await widget.get('[data-filter=reset]').trigger('click')
    expect([STATION.value, PASS.value]).toEqual([found.OPENS_AT, found.OPENS.key])
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowLeft' })
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
    expect(resetIn(widget)).toBe('false')
    await widget.get('[data-filter=reset]').trigger('click')
    expect([STATION.value, PASS.value]).toEqual([found.OPENS_AT, found.OPENS.key])
    expect(resetIn(widget)).toBe('true')
  })

})

describe('the page filter address', () => {
  test('writes each pick to the page address', async () => {
    const widget = mounted()
    await widget.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    const asked = new URLSearchParams(location.search)
    expect(asked.get('gauge')).toBe(STATION.value)
    expect(asked.get('pass')).toBe(PASS.value.replace('/', '-'))
  })

  test('opens on the gauge and the pass the address names', async () => {
    const other = gauges.TRACED.find(one => one.station !== found.OPENS_AT)!
    const trace = other.passes[0]!
    window.history
      .replaceState(null, '', `/?gauge=${other.station}&pass=${found.keyOf(trace).replace('/', '-')}`)
    mounted()
    await nextTick()
    expect([STATION.value, PASS.value]).toEqual([other.station, found.keyOf(trace)])
  })

  test.for(['gauge=NOWHERE', 'pass=0-0', 'gauge=&pass='])('keeps the pair the page '
                                                        + 'opens on for an address of %s', async asked => {
    window.history.replaceState(null, '', `/?${asked}`)
    mounted()
    await nextTick()
    expect([STATION.value, PASS.value]).toEqual([found.OPENS_AT, found.OPENS.key])
  })
})

describe('the page filter sheet', () => {
  test.for([
    { pad: 13, width: 360, wide: 334 },
    { pad: 14, width: 390, wide: 362 },
    { pad: 19, width: 414, wide: 376 },
    { pad: 16, width: 1024, wide: 362 }
  ])('pads its card $pad px in a window $width wide, its map $wide px across', ({ pad, wide, width }) => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width)
    const widget = mounted()
    expect(widget.find('[style*=padding]').attributes('style')).toContain(`var(--tm-space-${pad}) var(--tm-space-${pad})`)
    expect(widget.find(`svg[viewBox^="0 0 ${wide} "]`).exists()).toBe(true)
  })
})
