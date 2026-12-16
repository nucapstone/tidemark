// @vitest-environment happy-dom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }             from 'vitest'
import { nextTick }                         from 'vue'

import { LANES, type Lane }               from '../../../../../docs/.vitepress/lib/shared/findings/coverage.ts'
import * as found                         from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { capsWidth }                      from '../../../../../docs/.vitepress/theme/components/findings/key.tsx'
import { PassLanes }                      from '../../../../../docs/.vitepress/theme/components/findings/lanes.tsx'
import { LanesFilter }                    from '../../../../../docs/.vitepress/theme/components/findings/reached.tsx'
import { test }                           from '../../../common/findings/page.ts'
import { FRAME, after, facing, resizing } from '../../../common/harness/mounting.ts'

/**
 * The page's body, which holds the figure, the page's filter, and the card
 * the filter sets on the page.
 */
type Page = DOMWrapper<HTMLElement>

/**
 * Mounts the figure and the coverage page's filter on the page with its
 * faces loaded, `filter` and `figure` standing in for them where a test
 * loads them afresh.
 */
async function mounted(filter = LanesFilter, figure = PassLanes): Promise<Page> {
  void facing()
  mount(filter, { attachTo: document.body })
  mount(figure, { attachTo: document.body })
  await nextTick()
  return new DOMWrapper(document.body)
}

/**
 * Reads the place the filter names and the sentence beneath the lanes.
 */
const shownIn = (page: Page): [string, string] =>
  [page.get('[data-filter=key] .font-title').text(), page.get('[data-visual=lanes] p[aria-live]').text()]

/**
 * The place a dot stands for, read from its label.
 */
const placeOf = (label: string): string => label.split(',')[0]!

/**
 * A place every pass reaching it leaves without a pair, and a place one pass
 * reaches without a pair beside the passes pairing there.
 */
const NONE = LANES.find(lane => lane.cells.every(cell => cell.paired === 0))!
const ONE  = LANES.find(lane => lane.cells.filter(cell => cell.paired === 0).length === 1)!

/**
 * Presses the first dot of `lane`'s place.
 */
async function pressing(page: Page, lane: Lane): Promise<void> {
  await page.get(`[data-visual=lanes] g[role=button][aria-label^="${lane.place.title},"]`).trigger('click')
}

describe('where each gauge sits across each pass', () => {
  test('draws a dot for every pass at every place it reaches, and a row for each in its table', async () => {
    const page  = await mounted()
    const cells = LANES.reduce((sum, lane) => sum + lane.cells.length, 0)
    expect([page.findAll('[data-visual=lanes] g[role=button]').length, page.findAll('[data-visual=lanes] details tbody tr').length])
      .toStrictEqual([cells, cells])
  })

  test('opens on the gauge every Findings figure opens on', async () => {
    const [name, said] = shownIn(await mounted())
    expect([name, said.startsWith('Pairs')])
      .toStrictEqual([LANES.find(one => one.place.station === found.OPENS_AT)!.place.title, true])
  })

  test('picks the place of the dot pressed, ringing its dots and naming it in the filter', async () => {
    const page  = await mounted()
    const other = page.findAll('[data-visual=lanes] g[role=button]')
      .find(dot => placeOf(dot.attributes('aria-label')!) !== shownIn(page)[0])!
    await other.trigger('click')
    const name  = placeOf(other.attributes('aria-label')!)
    const lane  = LANES.find(one => one.place.title === name)!
    expect([shownIn(page)[0], page.findAll('[data-visual=lanes] g.pointer-events-none').length])
      .toStrictEqual([name, lane.cells.length])
  })
})

describe('the lanes at a place few passes pair at', () => {
  test('names a place no pass pairs at as one', async () => {
    const page = await mounted()
    await pressing(page, NONE)
    expect([page.get('[data-filter=key] .caps').text(), shownIn(page)[1].startsWith('No pass pairs here.')]).toStrictEqual(['No pass pairs', true])
  })

  test('names the one pass reaching a place without a pair', async () => {
    const page = await mounted()
    await pressing(page, ONE)
    expect(shownIn(page)[1]).toMatch(/ Pass \d+ reaches it without a pair\.$/v)
  })

  test('numbers each lane bare in a narrow column', async () => {
    const resize = resizing()
    const page   = await mounted()
    await resize(390)
    expect(page.findAll('[data-visual=lanes] svg[role=group] > g > text').map(text => text.text()).slice(0, 2))
      .toStrictEqual(['7', '35'])
  })
})

describe('the lanes’ key and the page’s filter', () => {
  test.override({ frame: 'clocked' })

  test('keys every mark the lanes draw', async () => {
    const page = await mounted()
    expect(page.findAll('[data-visual=lanes] .tm-mark-key-row').map(row => row.text()))
      .toStrictEqual(['Under the swath', 'In the gap beneath', 'Past the swath’s edge', 'Reaches it, never pairs'])
  })

  test('picks the next place east from the map and resets to the place it opened on, its reset disabled while it stands there', async () => {
    const page   = await mounted()
    const opened = shownIn(page)[0]
    const reset  = (): string | undefined => page.get('[data-filter=reset]').attributes('aria-disabled')
    await page.get('[data-filter=key]').trigger('click')
    await flushPromises()
    await after(2 * FRAME)
    const homed = reset()
    await page.get('[data-map]').trigger('keydown', { key: 'ArrowRight' })
    const [moved, away] = [shownIn(page)[0], reset()]
    await page.get('[data-filter=reset]').trigger('click')
    expect([moved === opened, shownIn(page)[0], homed, away, reset()]).toStrictEqual([false, opened, 'true', 'false', 'true'])
  })
})

describe('the filter over where each gauge sits', () => {
  test('sizes its words for the widest name and detail of any place, the same on every pick', async () => {
    // Give the earlier page both widths even when the shuffle puts this test first.
    const day   = found.dayOf(found.OPENS)
    const empty = 'No pass pairs'
    const pen   = { font: '', measureText: (words: string) => ({ width: words.length }) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(pen as unknown as CanvasRenderingContext2D)
    capsWidth(day)
    capsWidth(empty)

    // The filter needs fresh widths and the figure must share its choice of gauge.
    vi.resetModules()
    const [{ LanesFilter: filter }, { PassLanes: figure }] = await Promise.all([
      import('../../../../../docs/.vitepress/theme/components/findings/reached.tsx'),
      import('../../../../../docs/.vitepress/theme/components/findings/lanes.tsx')
    ])
    document.documentElement.style.setProperty('--tm-text-11.2', '10px')
    document.documentElement.style.setProperty('--tm-tracking-0.1', '3em')
    pen.measureText = vi.fn((words: string) => ({ width: words.length * 9 }))
    const page  = await mounted(filter, figure)
    const sized = () => {
      const named = page.get<HTMLElement>('[data-filter=key] .grid')
      return {
        detail : named.get('.caps').text(),
        room   : named.element.style.width,
        title  : named.get('.font-title').text().length * 9
      }
    }
    const opened = sized()
    await pressing(page, NONE)
    const moved = sized()
    expect(pen.measureText).toHaveBeenCalledWith(day)
    expect(pen.measureText).toHaveBeenCalledWith(empty.toUpperCase())
    expect(opened.detail).toMatch(/^\d{4}-\d{2}-\d{2}$/u)
    expect(moved.detail).toBe(empty)
    // Thirteen letters at nine pixels each plus thirty pixels of tracking per letter.
    expect([opened.room, moved.room]).toStrictEqual(['507px', '507px'])
    expect(Math.max(opened.title, moved.title)).toBeLessThanOrEqual(507)
  })
})
