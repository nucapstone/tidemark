// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }                  from 'vitest'
import { nextTick }                              from 'vue'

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

import { SECTIONS }              from '../../../../../lib/shared/site/registries.ts'
import { openerOf }              from '../../../../../lib/shared/site/routes.ts'
import { RISE }                  from '../../../../../lib/shared/front/schemas.ts'
import { ReadingOrder }          from '../../../../../theme/components/front/reading-order/reading-order.ts'
import { type Site, built }      from '../../../../common/front.ts'
import { asking, holding, test } from '../../../../common/mounting.ts'
import { mapOf }                 from '../../../../common/plates.ts'

Object.assign(site, await built())

/**
 * Where the page lays each part of the staff out, since happy-dom lays out
 * nothing. The rows stand a hundred apart and read upward, so the first row
 * sits lowest, the datum stands under all of them, and a question's line
 * stands twenty high, so each row spans five of them.
 */
const FLOOR = 600
const LINE  = 20
/**
 * How tall each row measures before the staff rounds it up to whole lines of
 * its question, where the second runs a hundredth of a line past five, which
 * the browser's rounding of its line boxes can add.
 */
const MEASURED = [91, 100.1, 101, 100, 100, 100]

document.head.insertAdjacentHTML('beforeend', `<style>.tm-reading-asks { line-height: ${LINE}px }</style>`)

const rowTop = (index: number): number => FLOOR - 100 * (index + 1)

/**
 * Lays the staff's parts out `drop` further down the page, each number's
 * figures ending 62 across it.
 */
function laying(drop = 0): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function laid(
    this: HTMLElement
  ) {
    const index = [...this.parentElement?.children ?? []].indexOf(this)
    if (this.classList.contains('tm-reading-datum')) return new DOMRect(0, FLOOR + drop, 0, 0)
    if (this.classList.contains('tm-reading-number')) return new DOMRect(26, 0, 36, 0)
    if (!this.classList.contains('tm-reading-row')) return new DOMRect()
    return new DOMRect(0, rowTop(index) + drop, 0, MEASURED[index])
  })
}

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
  laying()
  const staff = mount(ReadingOrder, { attachTo: document.body })
  return {
    staff : staff,
    tick  : now => { const run = next; next = undefined; run?.(now) },
    top   : () => Number(staff.get<SVGSVGElement>('.tm-reading-water').element.style.top.replace('px', ''))
  }
}

/**
 * How much the caption of the section at `index` shows while the plate is
 * handed over, where nothing means its class decides.
 */
const captionShown = (staff: VueWrapper, index: number): string =>
  staff.get<HTMLElement>(`.tm-reading-told [data-section="${index}"]`).element.style.opacity

/**
 * Runs the frames the staff has asked for, `frames` of them at sixty a second
 * from frame `from` onward.
 */
function running(tick: (now: number) => void, from: number, frames: number): void {
  for (let frame = from; frame < from + frames; frame += 1) tick(frame * 1000 / 60)
}

/**
 * Rests the pointer on a rung for as long as the staff waits before it answers.
 */
async function pointAt(staff: VueWrapper, index: number): Promise<void> {
  await staff.findAll('.tm-reading-rung')[index]!.trigger('mouseenter')
  vi.advanceTimersByTime(RISE.dwell * 1000)
  await nextTick()
}

describe('the reading order', () => {
  test('stands one rung per section in reading order, each linking the page that section opens on', () => {
    const { staff } = staffed()
    const rungs     = staff.findAll('.tm-reading-rung')
    expect(rungs.map(rung => rung.attributes('href')))
      .toStrictEqual(SECTIONS.map(section => `/under${openerOf(site.sidebar, section.slug).link}`))
    expect(rungs[0]!.text())
      .toBe(`${SECTIONS[0].label}${SECTIONS[0].asks}${openerOf(site.sidebar, 'background').title}`)
  })

  test('paints each section’s number beside its rung, where a screen reader leaves it to the list', () => {
    const numbers = staffed().staff.findAll('.tm-reading-number')
    expect(numbers.map(number => [number.text(), number.attributes('aria-hidden')]))
      .toStrictEqual(SECTIONS.map((_, index) => [String(index + 1).padStart(2, '0'), 'true']))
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

  test('rounds each row up to whole lines of its question, taking the browser’s rounding as none', () => {
    const rows = staffed().staff.findAll<HTMLElement>('.tm-reading-row')
    expect(rows.map(row => row.element.style.minHeight))
      .toStrictEqual(['100px', '100px', '120px', '100px', '100px', '100px'])
  })
})

/**
 * Waits for every plate a reached section loads, and for the page to show it.
 */
const settled = (): Promise<unknown> => vi.dynamicImportSettled().then(flushPromises)

describe('reaching for a rung', () => {
  test.for(SECTIONS.map((section, index) => ({ index, section })))(
    'lights $section.label on the staff and shows its caption and its drawing on the plate',
    async ({ index, section }) => {
      const { staff } = staffed()
      await pointAt(staff, index)
      const shown = staff.findAll('.tm-reading-plate > :not(.tm-opened-stack) > .tm-reading-shown')
      expect(shown.map(layer => layer.attributes('data-section'))).toStrictEqual([`${index}`, `${index}`])
      expect(shown[1]!.text()).toContain(section.today)
      expect(staff.findAll('.tm-reading-row.tm-reading-on .tm-caps').map(on => on.text()))
        .toStrictEqual([section.label])
      expect(staff.findAll('.tm-reading-graduation').map(graduation => graduation.classes('tm-reading-on')))
        .toStrictEqual(SECTIONS.map((_, at) => at === index))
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
    expect(staff.find('.tm-reading-shown .tm-reading-terminal').exists()).toBe(true)
    expect(staff.find('.tm-reading-record').exists()).toBe(false)
  })

  test('answers a keyboard at once, with no rest', async () => {
    const { staff } = staffed()
    await staff.findAll('.tm-reading-rung')[4]!.trigger('focus')
    expect(staff.find('.tm-reading-shown .tm-reading-record').exists()).toBe(true)
  })

  test('loads what each section opens on, and where its drawing sits, once a reader reaches it', async () => {
    const { staff, tick } = staffed()
    const loaded          = () => ['.tm-opened-stack', '.tm-locator-words .tm-reading-stack']
      .map(stack => staff.findAll(`${stack} > .tm-reading-layer`)
        .map(layer => layer.attributes('data-section')))
    await settled()
    const first = loaded()
    await staff.findAll('.tm-reading-rung')[4]!.trigger('focus')
    await settled()
    running(tick, 0, 120)
    expect([first, loaded()]).toStrictEqual([[['0'], ['0']], [['0', '4'], ['0', '4']]])
    expect(Number(staff.get('.tm-locator-lit').attributes('y'))).toBeCloseTo(mapOf(4).lit.y, 1)
  })
})

describe('the water behind the rungs', () => {
  test('stands at the first rung’s top edge once the staff is laid out', () => {
    const { top } = staffed()
    expect(top()).toBe(rowTop(0) - RISE.head)
  })

  test.each([
    { hold: () => asking('reduce'), still: 'reduced motion is on'     },
    { hold: holding,                still: 'the site’s drawings hold' }
  ])('jumps straight to a rung a reader reaches for while $still', async ({ hold }) => {
    await hold()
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

  test('hands the plate over as it rises, the new section showing by the share of the way come', async () => {
    const { staff, tick } = staffed()
    await staff.findAll('.tm-reading-rung')[4]!.trigger('focus')
    await nextTick()
    const began = [captionShown(staff, 0), captionShown(staff, 4)]
    running(tick, 0, 12)
    const rising = Number(captionShown(staff, 4))
    running(tick, 12, 120)
    expect(began).toStrictEqual(['1', '0'])
    expect(rising).toBeGreaterThan(0)
    expect(rising).toBeLessThan(1)
    expect([captionShown(staff, 0), captionShown(staff, 4)]).toStrictEqual(['', ''])
  })
})

/**
 * The staff mounted where the page moves every part down `drop` once it lays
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
  laying(drop)
  return { resized: () => resized!(), top }
}

describe('a staff the page lays out anew', () => {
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

  test('rules the staff from the datum up, a graduation along each section’s top edge', async () => {
    const { staff } = staffed()
    await nextTick()
    const ruled = staff.get('.tm-reading-ladder g').html()
    expect(['tr-rail', 'tr-tick', 'tr-tick-mid', 'tr-datum'].filter(mark => !ruled.includes(mark)))
      .toStrictEqual([])
    expect(staff.findAll('.tm-reading-graduation').map(graduation => graduation.attributes('d')))
      .toStrictEqual(SECTIONS.map((_, index) => `M14 ${rowTop(index)} H62`))
  })
})
