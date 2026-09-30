// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

const site = vi.hoisted((): Site => ({ frontmatter: {}, sidebar: {} }))

/**
 * VitePress resolves this against the site's own base only inside a build, and
 * hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({
    frontmatter : { value: site.frontmatter },
    theme       : { value: { sidebar: site.sidebar } }
  }),
  withBase : (path: string) => `/under${path}`
}))

import { FRONT_KEY, type Front } from '../../../../../lib/shared/site/content-schemas.ts'
import { SECTIONS }              from '../../../../../lib/shared/site/registries.ts'
import { openerOf }              from '../../../../../lib/shared/site/routes.ts'
import { RISE }                  from '../../../../../lib/shared/front/schemas.ts'
import { ReadingOrder }          from '../../../../../theme/components/front/reading-order/reading-order.ts'
import { type Site, built }      from '../../../../common/front.ts'
import { asking, test }          from '../../../../common/mounting.ts'

Object.assign(site, await built())

/**
 * Where the page lays each part of the staff out, since happy-dom lays out
 * nothing. The rungs stand a hundred apart and read upward, so the first row
 * sits lowest, and the datum stands under all of them.
 */
const FLOOR = 600

/**
 * The staff mounted on a page that lays it out, with each frame it requests
 * held back until `tick` runs it at a moment the test names.
 */
function staffed(): { staff: VueWrapper, tick: (now: number) => void, top: () => number } {
  let next: FrameRequestCallback | undefined
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => {
    next = run
    return 1
  })
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function laid(this: HTMLElement) {
    if (this.classList.contains('tm-reading-datum')) return FLOOR
    if (!this.classList.contains('tm-reading-row')) return 10
    return FLOOR - 100 * ([...this.parentElement!.children].indexOf(this) + 1)
  })
  const staff = mount(ReadingOrder, { attachTo: document.body })
  return {
    staff : staff,
    tick  : now => { const run = next; next = undefined; run?.(now) },
    top   : () => Number(staff.get<SVGSVGElement>('.tm-reading-water').element.style.top.replace('px', ''))
  }
}

const rowTop = (index: number): number => FLOOR - 100 * (index + 1)

describe('the reading order', () => {
  test('stands one rung per section in reading order, each linking the page that section opens on', () => {
    const { staff } = staffed()
    const rungs     = staff.findAll('.tm-reading-rung')
    expect(rungs.map(rung => rung.attributes('href')))
      .toStrictEqual(SECTIONS.map(section => `/under${openerOf(site.sidebar, section.slug).link}`))
    expect(rungs[0]!.text()).toBe(
      `01 · Background${SECTIONS[0].asks}${openerOf(site.sidebar, 'background').title}`
    )
  })

  test('shows every question and every opening page at rest, without a reader reaching for one', () => {
    const { staff } = staffed()
    for (const section of SECTIONS) {
      expect(staff.text()).toContain(section.asks)
      expect(staff.text()).toContain(openerOf(site.sidebar, section.slug).title)
    }
  })

  // The water and the ladder are set against the staff's own edge, which a bubble's padding would move.
  test('stands the staff in a bubble and the plate on one, the grid and the staff laying none', () => {
    const { staff } = staffed()
    const bubbled   = ['.tm-reading-held', '.tm-reading-held > .tm-reading-staff', '.tm-reading-plate']
      .map(part => staff.get(part).classes('tm-bubble'))
    expect([staff.classes('tm-bubble'), ...bubbled]).toStrictEqual([false, true, false, true])
  })
})

/**
 * Rests the pointer on a rung for as long as the staff waits before it answers.
 */
async function pointAt(staff: VueWrapper, index: number): Promise<void> {
  await staff.findAll('.tm-reading-rung')[index]!.trigger('mouseenter')
  vi.advanceTimersByTime(RISE.dwell * 1000)
  await nextTick()
}

describe('reaching for a rung', () => {
  test.for(SECTIONS.map((section, index) => ({ index, section })))(
    'sets the plate for $section.label to what it holds today, never restating its rung',
    async ({ index, section }) => {
      const { staff } = staffed()
      await pointAt(staff, index)
      const plate = staff.get('.tm-reading-plate')
      expect(plate.get('.tm-reading-today').text()).toBe(`Today${section.today}`)
      expect(plate.text()).not.toContain(section.asks)
      expect(staff.findAll('.tm-reading-on .tm-caps').map(on => on.text()))
        .toStrictEqual([`${String(index + 1).padStart(2, '0')} · ${section.label}`])
    }
  )


  test('leaves the plate as it was while a pointer only crosses a rung on its way past', async () => {
    const { staff } = staffed()
    await pointAt(staff, 5)
    const crossed = staff.findAll('.tm-reading-rung')[4]!
    await crossed.trigger('mouseenter')
    vi.advanceTimersByTime(RISE.dwell * 500)
    await crossed.trigger('mouseleave')
    vi.advanceTimersByTime(RISE.dwell * 1000)
    await nextTick()
    expect(staff.find('.tm-reading-terminal').exists()).toBe(true)
  })

  test('answers a keyboard at once, with no rest', async () => {
    const { staff } = staffed()
    await staff.findAll('.tm-reading-rung')[4]!.trigger('focus')
    expect(staff.find('.tm-reading-record').exists()).toBe(true)
  })
})

describe('the plate beside the staff', () => {
  test.for([
    { cut: 'sources',      index: 1, mark: '.tm-pin'   },
    { cut: 'related-work', index: 2, mark: '.tr-pip'   }
  ])('cuts the drawing $cut opens on into the plate, with ids of its own', async ({ cut, index, mark }) => {
    const { staff } = staffed()
    await staff.findAll('.tm-reading-rung')[index]!.trigger('focus')
    const sketch = staff.get(`.tm-reading-${cut}`)
    const ids    = [...sketch.html().matchAll(/\bid="([^"]+)"/gu)].map(([, id]) => id!)
    expect(sketch.findAll(mark).length).toBeGreaterThan(0)
    expect(sketch.attributes('inert')).toBeDefined()
    expect(ids.filter(id => !id.endsWith('-reading'))).toStrictEqual([])
  })

  test('sets the Background plate as the sum the section is built on, each letter in its own hue', () => {
    const { staff } = staffed()
    const formula   = staff.get('.tm-reading-background .tm-sum')
    expect(formula.attributes('aria-label')).toBe('z equals h plus d')
    expect(formula.findAll('i').map(term => [term.text(), term.classes().at(-1)]))
      .toStrictEqual([['z', 'tr-tone-z'], ['h', 'tr-tone-h'], ['d', 'tr-tone-d']])
  })

  test('loads the analysis graph for the Methods plate only once a reader reaches it', async () => {
    const { staff } = staffed()
    await pointAt(staff, 3)
    await vi.dynamicImportSettled()
    await nextTick()
    expect(staff.get('.tm-reading-methods').html()).toContain('tm-dag-step')
  })

  test('sets the Reference plate as the record its section opens on, field by field', async () => {
    const { staff } = staffed()
    await pointAt(staff, 4)
    expect(staff.get('.tm-reading-record b').text()).toBe('CoopsStation')
    expect(staff.findAll('.tm-reading-record dt').map(field => field.text()))
      .toStrictEqual(['identifier', 'latitude', 'longitude', 'name', 'retired'])
  })

  test('sets the Reproduce plate as its setup page’s code block, copied as every block is', async () => {
    const { staff } = staffed()
    const { setup } = site.frontmatter[FRONT_KEY] as Front
    await pointAt(staff, 5)
    const block = staff.get('.tm-reading-terminal > [class*="language-"]')
    expect(block.find('button.copy + .lang + pre.shiki').exists()).toBe(true)
    const shown     = setup.slice(setup.indexOf('<pre')).replaceAll(/<[^>]+>/gu, '').trim()
    expect(block.get('pre').text()).toBe(shown)
  })
})

describe('the water behind the rungs', () => {
  test('stands at the first rung’s top edge once the staff is laid out', () => {
    const { top } = staffed()
    expect(top()).toBe(rowTop(0) - RISE.head)
  })

  test('jumps straight to a rung a reader reaches for while reduced motion is on', async () => {
    await asking('reduce')
    const { staff, top } = staffed()
    await staff.findAll('.tm-reading-rung')[4]!.trigger('focus')
    expect(top()).toBe(rowTop(4) - RISE.head)
  })

  test('rises to the rung from rest, runs past it, and settles there', async () => {
    const { staff, tick, top } = staffed()
    await staff.findAll('.tm-reading-rung')[4]!.trigger('focus')
    const heights = Array.from({ length: 120 }, (_, frame) => {
      tick(frame * 1000 / 60)
      return top()
    })
    const [from, to] = [rowTop(0) - RISE.head, rowTop(4) - RISE.head]
    expect(heights[1]).toBe(from)
    expect(Math.min(...heights)).toBeLessThan(to)
    expect(Math.abs(heights.at(-1)! - to)).toBeLessThan(1)
  })

})

describe('a staff the page lays out anew', () => {
  /**
   * The staff mounted where the page moves every row down `drop` once it lays
   * the staff out again, with the observer the staff hands its resize to held
   * so the test can run it.
   */
  function relaid(drop: number): { resized: () => void, top: () => number } {
    let resized: (() => void) | undefined
    vi.stubGlobal('ResizeObserver', vi.fn(function observer(run: () => void) {
      resized = run
      return { disconnect: vi.fn<() => void>(), observe: vi.fn<() => void>() }
    }))
    const { top } = staffed()
    const laid    = vi.mocked(Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')!.get!)
    const before  = laid.getMockImplementation()!
    laid.mockImplementation(function moved(this: HTMLElement) { return before.call(this) + drop })
    return { resized: () => resized!(), top }
  }

  test('stands the water at its rung again while the water is still', async () => {
    await asking('reduce')
    const { resized, top } = relaid(40)
    resized()
    expect(top()).toBe(rowTop(0) + 40 - RISE.head)
  })

  test('leaves the moving water to run on toward the rung where the page now lays it', () => {
    const { resized, top } = relaid(40)
    const was              = top()
    resized()
    expect(top()).toBe(was)
  })
})

describe('the water’s layer and the staff’s ruling', () => {
  test('draws the fill, the surface, and the faint line beneath it down to the datum', () => {
    const { staff } = staffed()
    const water     = staff.get('.tm-reading-water')
    const drawn     = water.findAll('path').map(path => path.attributes('d')?.startsWith('M'))
    expect(drawn).toStrictEqual([true, true, true])
    expect(Number(water.attributes('height'))).toBe(FLOOR - rowTop(0) + RISE.head)
  })

  test('rules the staff from the datum up, with a rung beside each section’s name', async () => {
    const { staff } = staffed()
    await nextTick()
    const ladder = staff.get('.tm-reading-ladder').html()
    expect(ladder).toContain('tr-rail')
    expect(ladder).toContain('tr-datum')
    expect(staff.get('.tm-reading-ladder .tr-tick-top').attributes('d')?.match(/M/gu)?.length)
      .toBeGreaterThanOrEqual(SECTIONS.length)
  })
})
