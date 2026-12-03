// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick }                             from 'vue'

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

/**
 * Each section's feature, stood in by a button holding the section's slug.
 */
vi.mock('../../../../../../docs/.vitepress/theme/components/front/first-soundings/live.tsx', () =>
  import('../../../../common/front/live.ts'))

import { PAUSES } from '@tidemark/kit/drawing'

import { RISE, SOUNDINGS }                          from '../../../../../../docs/.vitepress/lib/shared/front/plate/schemas.ts'
import { openerOf }                                 from '../../../../../../docs/.vitepress/lib/shared/site/routes.ts'
import { FRONT_KEY, type Front }                    from '../../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { sounding }                                 from '../../../../../../docs/.vitepress/theme/components/front/first-soundings/rising.ts'
import { type Site, built }                         from '../../../../common/front/front.ts'
import { asking, browser, holding, resizing, test } from '../../../../common/harness/mounting.ts'
import * as staffing                                from '../../../../common/front/staff.ts'

Object.assign(site, built())

const { lit, rowTop, staffed } = staffing

describe('First Soundings', () => {
  test('stands one rung per sounding in the site’s order, each linking the page it opens on', () => {
    const { staff } = staffed()
    const rungs     = staff.findAll(sounding('rung'))
    expect(rungs.map(rung => rung.attributes('href')))
      .toStrictEqual(SOUNDINGS.map(section => `/under${openerOf(site.sidebar, section.slug).link}`))
    expect(rungs[0]!.text())
      .toBe(`${SOUNDINGS[0]!.label}${SOUNDINGS[0]!.asks}${openerOf(site.sidebar, 'background').title}`)
  })

  test('paints each section’s number beside its rung, where a screen reader leaves it to the list', () => {
    const numbers = staffed().staff.findAll(sounding('number'))
    expect(numbers.map(number => [number.text(), number.attributes('aria-hidden')]))
      .toStrictEqual([['01', 'true'], ['02', 'true'], ['03', 'true'], ['04', 'true']])
  })

  // The water and the ladder are set against the staff's own edge, which a bubble's padding would move.
  test('stands the staff in a bubble and the window on one, the grid and the staff laying none', () => {
    const { staff } = staffed()
    const [held, panel] = staff.element.children
    const bubbled       = [held, held?.firstElementChild, panel].map(part => part?.classList.contains('tm-bubble'))
    expect([staff.classes('tm-bubble'), ...bubbled]).toStrictEqual([false, true, false, true])
  })

  test('keeps the front page’s address once a link out of it turns the page’s data to the next page’s', async () => {
    const { staff } = staffed()
    const front     = site.frontmatter[FRONT_KEY] as Front
    onTestFinished(() => { site.frontmatter[FRONT_KEY] = front })
    Reflect.deleteProperty(site.frontmatter, FRONT_KEY)
    await staff.findAll(sounding('rung'))[1]!.trigger('focus')
    expect(staff.get(sounding('host')).text()).toBe(front.address)
  })

  test('rounds each row up to whole lines of its question, taking the browser’s rounding as none', () => {
    expect(staffing.rowHeights(staffed().staff)).toStrictEqual(['100px', '100px', '120px', '100px'])
  })
})

describe('reaching for a rung with the keyboard', () => {
  test('takes one stop of the Tab key, on the lit rung', async () => {
    const { staff } = staffed()
    await staff.findAll(sounding('rung'))[2]!.trigger('focus')
    expect(staff.findAll(sounding('rung')).map(rung => rung.attributes('tabindex')))
      .toStrictEqual(['-1', '-1', '0', '-1'])
  })

  test.each([
    { from: 1, key: 'ArrowUp',   to: 'Methods'    },
    { from: 1, key: 'ArrowDown', to: 'Background' },
    { from: 3, key: 'ArrowUp',   to: 'Reproduce'  },
    { from: 0, key: 'ArrowDown', to: 'Background' },
    { from: 0, key: 'End',       to: 'Reproduce'  },
    { from: 3, key: 'Home',      to: 'Background' }
  ])('moves the water from rung $from to $to on $key, the focus going with it', async ({ from, key, to }) => {
    const { staff } = staffed()
    await staff.findAll(sounding('rung'))[from]!.trigger('focus')
    await staff.findAll(sounding('rung'))[from]!.trigger('keydown', { key })
    expect(lit(staff)).toStrictEqual([to])
    expect(document.activeElement)
      .toBe(staff.findAll(sounding('rung')).find(rung => rung.text().startsWith(to))!.element)
  })

  test('leaves a key that moves no rung to the browser', async () => {
    const { staff } = staffed()
    const pressed   = new KeyboardEvent('keydown', { cancelable: true, key: 'Enter' })
    staff.findAll(sounding('rung'))[0]!.element.dispatchEvent(pressed)
    await nextTick()
    expect([pressed.defaultPrevented, ...lit(staff)]).toStrictEqual([false, 'Background'])
  })
})

describe('reaching for a rung with a pointer', () => {
  test.each([
    { moving: 'straight down',                          to: { clientX: 10, clientY: 20 } },
    { moving: 'twice as steeply as it moves rightward', to: { clientX: 15, clientY: 20 } }
  ])('answers a pointer moving $moving on a rung once it has rested for the dwell', async ({ to }) => {
    const { staff } = staffed()
    const rung      = staff.findAll(sounding('rung'))[1]!
    await rung.trigger('mousemove', { clientX: 10, clientY: 10 })
    await rung.trigger('mousemove', to)
    vi.advanceTimersByTime(RISE.dwell * 1000 - 1)
    const before = lit(staff)
    vi.advanceTimersByTime(1)
    await nextTick()
    expect([before, lit(staff)]).toStrictEqual([['Background'], ['Data']])
  })

  test('waits the longer aim for a pointer heading for the window, so a sweep across the rungs lights none', async () => {
    const { staff } = staffed()
    const rung      = staff.findAll(sounding('rung'))[2]!
    await rung.trigger('mousemove', { clientX: 10, clientY: 50 })
    await rung.trigger('mousemove', { clientX: 30, clientY: 45 })
    vi.advanceTimersByTime(RISE.dwell * 1000)
    await nextTick()
    const swept = lit(staff)
    vi.advanceTimersByTime(PAUSES.aim - RISE.dwell * 1000)
    await nextTick()
    expect([swept, lit(staff)]).toStrictEqual([['Background'], ['Methods']])
  })

  test('leaves the water where it stands while a pointer only crosses a rung on its way past', async () => {
    const { staff } = staffed()
    const crossed   = staff.findAll(sounding('rung'))[1]!
    await crossed.trigger('mousemove', { clientX: 10, clientY: 10 })
    vi.advanceTimersByTime(RISE.dwell * 500)
    await crossed.trigger('mouseleave')
    vi.advanceTimersByTime(PAUSES.aim)
    await nextTick()
    expect(lit(staff)).toStrictEqual(['Background'])
  })

  test('lets a pointer that hovers follow a rung’s link at once', () => {
    const { staff } = staffed()
    const press     = new MouseEvent('click', { cancelable: true })
    staff.findAll(sounding('rung'))[3]!.element.dispatchEvent(press)
    expect(press.defaultPrevented).toBe(false)
  })
})

describe('reaching for a rung by touch', () => {
  test('raises the water to a rung a touch presses first, and lets a press on the lit rung open its page',
    async () => {
      const { staff } = staffed({ touches: true })
      const pressed   = (index: number): boolean => {
        const press = new MouseEvent('click', { cancelable: true })
        staff.findAll(sounding('rung'))[index]!.element.dispatchEvent(press)
        return press.defaultPrevented
      }
      const first = pressed(3)
      await nextTick()
      expect([first, lit(staff), pressed(3)]).toStrictEqual([true, ['Reproduce'], false])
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
    await staff.findAll(sounding('rung'))[3]!.trigger('focus')
    expect(top()).toBe(rowTop(3) - RISE.head)
  })

  test('rises to the rung from rest, runs past it, and settles there', async () => {
    const { staff, tick, top } = staffed()
    await staff.findAll(sounding('rung'))[3]!.trigger('focus')
    const heights = Array.from({ length: 120 }, (_, frame) => {
      tick(frame * 1000 / 60)
      return top()
    })
    const [from, to] = [rowTop(0) - RISE.head, rowTop(3) - RISE.head]
    expect(heights[1]).toBe(from)
    expect(Math.min(...heights)).toBeLessThan(to)
    expect(Math.abs(heights.at(-1)! - to)).toBeLessThan(1)
  })
})

describe('the water’s layer and the staff’s ruling', () => {
  test('draws the fill, the surface, and the faint line beneath it down to the datum', () => {
    const { staff, tick } = staffed()
    staffing.running(tick, 0, 2)
    const water = staff.get(sounding('water'))
    expect(water.findAll('path').map(path => path.attributes('d')?.startsWith('M'))).toStrictEqual([true, true, true])
    expect(Number(water.attributes('height'))).toBe(staffing.FLOOR - rowTop(0) + RISE.head)
  })

  test('rules the staff from the datum up, a graduation along each section’s top edge', async () => {
    const { staff } = staffed()
    await nextTick()
    const ruled = staff.get(`${sounding('ladder')} g`).html()
    expect(['tr-rail', 'tr-tick', 'tr-tick-mid', 'tr-datum'].filter(mark => !ruled.includes(mark)))
      .toStrictEqual([])
    expect(staff.findAll(`${sounding('ladder')} > path`).map(graduation => graduation.attributes('d')))
      .toStrictEqual(SOUNDINGS.map((_, index) => `M14 ${rowTop(index)} H62`))
  })
})

/**
 * The staff mounted where the page moves every part down `drop` and stands the
 * window's frame `framed` tall of itself once it lays the staff out again, as
 * `resized` tells the staff it has.
 */
function relaid(
  drop   : number,
  framed : number = 0
): Omit<ReturnType<typeof staffed>, 'tick'> & { resized: () => Promise<void> } {
  const resize         = resizing()
  const { staff, top } = staffed()
  staffing.laying(drop, framed)
  return { resized: () => resize(staffing.WIDE), staff, top }
}

describe('a staff the page lays out anew', () => {
  test('stands the water at its rung again while the water is still', async () => {
    await asking('reduce')
    const { resized, top } = relaid(40)
    await resized()
    expect(top()).toBe(rowTop(0) + 40 - RISE.head)
  })

  test('leaves the moving water to run on toward the rung where the page now lays it', async () => {
    const { resized, top } = relaid(40)
    const was              = top()
    await resized()
    expect(top()).toBe(was)
  })

  test.each([
    { rows: ['120px', '120px', '120px', '120px'], width: 960 },
    { rows: ['100px', '100px', '120px', '100px'], width: 959 }
  ])('stands the staff as tall as the window only from 60rem up, stretch let go, at $width', async ({ rows, width }) => {
    browser().setViewport({ width })
    const { resized, staff } = relaid(0, 460)
    await resized()
    expect(staffing.rowHeights(staff)).toStrictEqual(rows)
    expect(staff.get<HTMLElement>(sounding('browser')).element.style.flex).toBe('')
  })
})

/**
 * Every path the staff draws, once the page has answered.
 */
async function drawn(staff: ReturnType<typeof staffed>['staff']): Promise<string[]> {
  await nextTick()
  return staff.findAll(`${sounding('staff')} path`).flatMap(path => path.attributes('d') ?? [])
}

describe('a staff in a frame the page hides', () => {
  test('draws nothing while the staff measures nothing, and draws the water once the page shows it', async () => {
    const resize          = resizing()
    const { staff, tick } = staffed({ laid: false })
    staffing.running(tick, 0, 2)
    expect(await drawn(staff)).toStrictEqual([])
    staffing.laying()
    await resize(staffing.WIDE)
    staffing.running(tick, 2, 2)
    expect((await drawn(staff)).filter(d => d.includes('NaN'))).toStrictEqual([])
    expect(staff.findAll(`${sounding('water')} path`).map(path => path.attributes('d')?.startsWith('M')))
      .toStrictEqual([true, true, true])
  })

  test('keeps the layout it last had once the page hides a staff it laid out, and draws no NaN', async () => {
    const resize          = resizing()
    const { staff, tick } = staffed()
    staffing.running(tick, 0, 2)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0)
    await resize(0)
    staffing.running(tick, 2, 2)
    expect((await drawn(staff)).filter(d => d.includes('NaN'))).toStrictEqual([])
    expect(staff.get(sounding('water')).attributes('width')).toBe(String(staffing.WIDE))
  })
})
