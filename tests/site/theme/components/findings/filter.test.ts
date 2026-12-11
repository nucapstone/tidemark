// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { greatest }                         from 'd3-array'
import { describe, expect, vi }             from 'vitest'
import { nextTick }                         from 'vue'

import * as gauges                                 from '../../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found                                  from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { PageFilter }                              from '../../../../../docs/.vitepress/theme/components/findings/filter.tsx'
import { capsWidth }                               from '../../../../../docs/.vitepress/theme/components/findings/key.tsx'
import { PASS, STATION }                           from '../../../../../docs/.vitepress/theme/shared/picks.ts'
import { mounted, test }                           from '../../../common/findings/page.ts'
import { FRAME, after, asking, facing, observing } from '../../../common/harness/mounting.ts'

/**
 * The page's body, which holds the filter's head and the card it sets on the
 * page.
 */
type Page = DOMWrapper<HTMLElement>

/**
 * Reads whether the filter's card stands open.
 */
const openIn = (widget: Page): boolean => widget.get('[data-filter=card]').attributes('data-state') === 'open'

/**
 * Presses the key and waits for the card's motion to end.
 */
async function opening(widget: Page): Promise<void> {
  await widget.get('[data-filter=key]').trigger('click')
  await flushPromises()
  await after(2 * FRAME)
}

/**
 * Reads the reset's disabled state.
 */
const resetIn = (widget: Page): string | undefined =>
  widget.get('[data-filter=reset]').attributes('aria-disabled')

describe('the page filter opening', () => {
  test.override({ frame: 'clocked' })

  test('opens from the key, takes the focus, and shuts on Escape, handing the focus back', async () => {
    const widget = await mounted()
    expect(openIn(widget)).toBe(false)
    await opening(widget)
    expect(openIn(widget)).toBe(true)
    expect(widget.get('[role=dialog]').element.contains(document.activeElement)).toBe(true)
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    await flushPromises()
    await after(2 * FRAME)
    expect(openIn(widget)).toBe(false)
    expect(document.activeElement).toBe(widget.get('[data-filter=key]').element)
  })

  test('names the key with the gauge and the day it shows', async () => {
    const button = (await mounted()).get('[data-filter=key]')
    const shown  = [...button.findAll('.font-title, .tabular-nums')].map(part => part.text())
    expect(button.attributes('aria-label')).toMatch(new RegExp(`^${shown.join(', ')}, Filter: `, 'u'))
  })

  test('opens at once under reduced motion', async () => {
    await asking('reduce')
    const widget = await mounted()
    await opening(widget)
    expect(openIn(widget)).toBe(true)
  })

  test('sizes the pass’s words again once the faces load', async () => {
    const loads  = facing('loading')
    mount(PageFilter, { attachTo: document.body })
    await nextTick()
    const widget = new DOMWrapper(document.body)
    await opening(widget)
    await loads
    expect((widget.get('[data-pass]').element as HTMLElement).dataset.whole).toMatch(/\|loading$/u)
  })

})

describe('the page filter key', () => {
  test('keeps its words to the widest detail whatever the gauge, cutting a longer name short', async () => {
    const pen = { font: '', measureText: (words: string) => ({ width: words.length * 9 }) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
    const widget  = await mounted()
    const words   = (): string | undefined => widget.get('[data-filter=key] [style*=width]').attributes('style')
    const opened  = words()
    const longest = greatest(gauges.TRACED, one => one.name.length)!
    STATION.value = longest.station
    await nextTick()
    expect([opened, words(), longest.name.length > found.dayOf(found.OPENS).length])
      .toStrictEqual([`width: ${9 * found.dayOf(found.OPENS).length}px;`, opened, true])
  })

  test('measures on the stand-in its own test sets, whatever stand-in an earlier test measured on', () => {
    void facing()
    for (const per of [9, 7]) {
      const pen = { font: '', measureText: (words: string) => ({ width: words.length * per }) }
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
      expect(capsWidth(`order probe ${per}`)).toBe(per * 'order probe 0'.length)
    }
  })
})

describe('the page filter shutting', () => {
  test.override({ frame: 'clocked' })

  test.for(['[aria-label="Close the filters"]', '[data-filter=backdrop]'])('shuts from %s', async shut => {
    const widget = await mounted()
    await opening(widget)
    await widget.get(shut).trigger('click')
    await after(2 * FRAME)
    expect(openIn(widget)).toBe(false)
  })

  test('stops drawing the card once it shuts where no motion runs', async () => {
    await asking('reduce')
    const widget = await mounted()
    await opening(widget)
    await widget.get('[aria-label="Close the filters"]').trigger('click')
    await flushPromises()
    expect([widget.get<HTMLElement>('[data-filter=card]').element.style.visibility, widget.find('[data-map]').exists()])
      .toStrictEqual(['hidden', false])
  })
})

describe('the page filter picking', () => {
  test.override({ frame: 'clocked' })

  test('picks the gauge to the east with the arrow key', async () => {
    const widget = await mounted()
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
  test.override({ frame: 'clocked' })

  test('picks the gauge’s first pass where a press lands at the span strip’s west end', async () => {
    const widget = await mounted()
    await opening(widget)
    await widget.get('[data-month] svg[role=group]').trigger('pointerdown', { clientX: 0 })
    const first = gauges.tracedOf(STATION.value).passes
      .toSorted((a, b) => a.time.localeCompare(b.time))[0]!
    expect(PASS.value).toBe(found.keyOf(first))
  })

  test('picks the pass a day holds', async () => {
    const widget = await mounted()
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
    const widget = await mounted()
    await opening(widget)
    const trace  = gauges.tracedOf(STATION.value).passes
      .find(one => one.time.slice(0, 7) !== found.OPENS.time.slice(0, 7))!
    PASS.value = found.keyOf(trace)
    await flushPromises()
    expect(widget.find(`button[data-day="${found.dayOf(trace)}"][aria-pressed=true]`).exists()).toBe(true)
  })

})

describe('the page filter reset', () => {
  test.override({ frame: 'clocked' })

  test('keeps its reset disabled at the pair the page opens on, and resets to it', async () => {
    const widget = await mounted()
    await opening(widget)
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
  test.override({ frame: 'clocked' })

  test('writes each pick to the page address', async () => {
    const widget = await mounted()
    await opening(widget)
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
    await mounted()
    await nextTick()
    expect([STATION.value, PASS.value]).toEqual([other.station, found.keyOf(trace)])
  })

  test.for(['gauge=NOWHERE', 'pass=0-0', 'gauge=&pass='])('keeps the pair the page '
                                                        + 'opens on for an address of %s', async asked => {
    window.history.replaceState(null, '', `/?${asked}`)
    await mounted()
    await nextTick()
    expect([STATION.value, PASS.value]).toEqual([found.OPENS_AT, found.OPENS.key])
  })
})

describe('the page filter sheet', () => {
  test.override({ frame: 'clocked' })

  test.for([
    { pad: 13, width: 360, wide: 334 },
    { pad: 14, width: 390, wide: 362 },
    { pad: 19, width: 414, wide: 376 },
    { pad: 16, width: 1024, wide: 362 }
  ])('pads its card $pad px in a window $width wide, its map $wide px across', async ({ pad, wide, width }) => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width)
    const widget = await mounted()
    await opening(widget)
    expect(widget.find('[data-filter=card] [style*=padding]').attributes('style')).toContain(`var(--tm-space-${pad}) var(--tm-space-${pad})`)
    expect(widget.find(`svg[viewBox^="0 0 ${wide} "]`).exists()).toBe(true)
  })
})

/**
 * Sets a figure placed as `name` on the page, its root as the page's
 * placement marks it.
 */
function placed(name: string): HTMLElement {
  const figure = Object.assign(document.createElement('div'), { className: 'figure' })
  figure.dataset.visual = name
  document.body.append(figure)
  return figure
}

/**
 * Reads, for each tick over the key, whether it stands filled.
 */
const ticksIn = (widget: Page): boolean[] =>
  widget.findAll('[data-filter=ticks] circle').map(tick => tick.attributes('data-on') !== undefined)

describe('the page filter ticks', () => {
  test('counts the figures the pick drives as each arrives or leaves, once each with the drawing inside it, leaving the others out', async () => {
    const traced = placed('traced')
    placed('residuals')
    const widget = await mounted()
    const before = ticksIn(widget)
    placed('crossing').append(placed('crossing'))
    await flushPromises()
    const [arrived, said] = [ticksIn(widget), widget.get('[data-filter=ticks]').text()]
    traced.remove()
    await flushPromises()
    expect([before, arrived, said, ticksIn(widget)]).toStrictEqual([[false], [false, false], 'Sets 2 figures', [false]])
  })

  test('draws no ticks on a page whose figures the pick drives none of', async () => {
    placed('residuals')
    const widget = await mounted()
    expect(widget.find('[data-filter=ticks]').exists()).toBe(false)
  })

  test.for([
    { heights: [0, 300, 120], on: [false, true, false], said: 'Figure 2 of 3' },
    { heights: [200, 0, 0], on: [true, false, false], said: 'Figure 1 of 3' },
    { heights: [0, 0, 0], on: [false, false, false], said: 'Sets 3 figures' }
  ])('fills the tick of the figure the window shows most of, for $heights px shown', async ({ heights, on, said }) => {
    const view    = observing()
    const figures = ['traced', 'telescope', 'crossing'].map(placed)
    const widget  = await mounted()
    await view(figures.map((target, at) => ({ intersectionRect: { height: heights[at]! } as DOMRectReadOnly, isIntersecting: heights[at]! > 0, target })))
    expect([ticksIn(widget), widget.get('[data-filter=ticks]').text()]).toStrictEqual([on, said])
  })
})
