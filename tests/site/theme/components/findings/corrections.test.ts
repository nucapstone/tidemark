// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'

import * as corrections                       from '../../../../../docs/.vitepress/lib/shared/findings/corrections.ts'
import { Corrections }                        from '../../../../../docs/.vitepress/theme/components/findings/corrections.tsx'
import { observing, test }                    from '../../../common/harness/mounting.ts'

vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => `/under${path}` }))

const every = corrections.GROUPS.flatMap(group => group.corrections)

/**
 * The widget on the page, so the focus can move among its headings.
 */
const placed = (): VueWrapper => mount(Corrections, { attachTo: document.body })

/**
 * The verdict each row the widget shows carries.
 */
const verdicts = (widget: VueWrapper): string[] =>
  widget.findAll('article[data-verdict]').map(row => row.attributes('data-verdict')!)

/**
 * The bar keys in the order the page sets them, one for each verdict.
 */
const keys = (widget: VueWrapper): DOMWrapper<Element>[] => widget.findAll('button[aria-pressed]')

/**
 * The row headings in the order the widget shows them.
 */
const headings = (widget: VueWrapper): DOMWrapper<Element>[] => widget.findAll('button[data-heading]')

/**
 * The keys of the rows standing open.
 */
const standing = (widget: VueWrapper): string[] =>
  headings(widget).filter(heading => heading.attributes('aria-expanded') === 'true')
    .map(heading => heading.attributes('id')!.replace(/-heading$/u, ''))

/**
 * The card of the correction `key`.
 */
const cardOf = (widget: VueWrapper, key: string): DOMWrapper<Element> => widget.find(`[id="${key}-card"]`)

/**
 * Moves the focus onto `heading`.
 */
const focused = (heading: DOMWrapper<Element> | undefined): void => { (heading!.element as HTMLElement).focus() }

describe('the corrections widget', () => {
  test('opens on the first correction that did not hold, each under its group', () => {
    const widget = placed()
    expect(widget.findAll('section').map(group => group.find('h3').text()))
      .toStrictEqual(corrections.GROUPS.map(group => group.name))
    expect(verdicts(widget)).toHaveLength(corrections.counts().all)
    expect(standing(widget)).toStrictEqual([corrections.leading(corrections.GROUPS)!.key])
    expect(corrections.leading(corrections.GROUPS)!.verdict).not.toBe('held')
  })

  test('sets a bar for each verdict, counting its corrections and naming what it means', () => {
    const counted = corrections.counts()
    const widget  = placed()
    const group   = widget.get('[data-toggle-group-root]')
    const bars    = keys(widget)
    expect([group.attributes('tabindex'), group.find('a[href^="#"]').exists(), bars.map(key => key.attributes('tabindex'))])
      .toStrictEqual([undefined, false, ['0', '-1', '-1', '-1']])
    expect(bars.map(key => key.text())).toStrictEqual(
      corrections.VERDICTS.map(verdict => `${corrections.WORDS[verdict]} ${counted[verdict]}`)
    )
    expect(bars.map(key => key.attributes('aria-label'))).toStrictEqual(
      corrections.VERDICTS.map(verdict => `${corrections.WORDS[verdict]}, ${counted[verdict]} corrections`)
    )
    expect(bars.map(key => key.attributes('title'))).toStrictEqual(
      corrections.VERDICTS.map(verdict => `${corrections.WORDS[verdict]} means ${corrections.MEANINGS[verdict]}`)
    )
  })

  test('words its hint for one verdict at a time and sets no key to open or fold every row', () => {
    const widget = placed()
    expect(widget.text()).not.toContain('Command')
    expect(widget.text()).not.toContain('Expand all')
    expect(widget.text()).not.toContain('Collapse all')
  })
})

describe('the corrections widget shows one verdict at a time', () => {
  test.each(corrections.VERDICTS.map((verdict, at) => [verdict, at] as const))('shows %s alone on a press', async (verdict, at) => {
    const widget = placed()
    await keys(widget)[at]!.trigger('click')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set([verdict]))
    expect(verdicts(widget)).toHaveLength(corrections.counts()[verdict])
    await keys(widget)[at]!.trigger('click')
    expect(verdicts(widget)).toHaveLength(corrections.counts().all)
  })

  test('replaces the verdict shown with another on a press, and a Command press adds none', async () => {
    const widget = placed()
    await keys(widget)[0]!.trigger('click')
    await keys(widget)[1]!.trigger('click', { metaKey: true })
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['open']))
    await keys(widget)[0]!.trigger('click', { ctrlKey: true })
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['failed']))
  })

  test('opens the first correction in view where the verdict shown leaves the open one out', async () => {
    const widget = placed()
    await keys(widget)[corrections.VERDICTS.indexOf('open')]!.trigger('click')
    const first = corrections.leading(corrections.shownIn('open'))!
    expect(standing(widget)).toStrictEqual([first.key])
  })

  test('leaves every row folded on a verdict pressed after the reader folded the open one', async () => {
    const widget = placed()
    await headings(widget).find(each => each.attributes('aria-expanded') === 'true')!.trigger('click')
    await keys(widget)[0]!.trigger('click')
    expect(standing(widget)).toStrictEqual([])
  })

  test('keeps the row open on a verdict press that leaves it in view', async () => {
    const widget = placed()
    const one    = every.filter(each => each.verdict === 'failed')[1]!
    await widget.get(`[id="${one.key}-heading"]`).trigger('click')
    await keys(widget)[corrections.VERDICTS.indexOf('failed')]!.trigger('click')
    expect(standing(widget)).toStrictEqual([one.key])
  })
})

describe('the corrections widget opens one row at a time', () => {
  test('folds the open row on opening another, and folds a row on pressing it open', async () => {
    const widget = placed()
    const [first, second] = headings(widget)
    await second!.trigger('click')
    expect(standing(widget)).toStrictEqual([second!.attributes('id')!.replace(/-heading$/u, '')])
    expect(first!.attributes('aria-expanded')).toBe('false')
    await second!.trigger('click')
    expect(standing(widget)).toStrictEqual([])
  })

  test('holds the heading pressed where it stood by moving the page as far as it moved', async () => {
    const widget = placed()
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(vi.fn())
    const top    = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    top.mockReturnValueOnce({ top: 300 } as DOMRect).mockReturnValueOnce({ top: 180 } as DOMRect)
    await headings(widget)[2]!.trigger('click')
    expect(scroll).toHaveBeenCalledWith(0, -120)
    scroll.mockRestore()
    top.mockRestore()
  })

  test('keeps a folded card out of the tab order and an open one in it', () => {
    const widget = placed()
    const open   = standing(widget)[0]!
    expect(cardOf(widget, open).attributes('inert')).toBeUndefined()
    const folded = every.find(each => each.key !== open)!
    expect(cardOf(widget, folded.key).attributes('inert')).toBeDefined()
  })

  test('sets no padding above or below a folded card', () => {
    const widget = placed()
    const folded = every.find(each => each.key !== standing(widget)[0])!
    expect([...cardOf(widget, folded.key).element.classList].filter(name => /^p[bty]-/u.test(name))).toStrictEqual([])
  })

  test('folds without motion under a reduced-motion setting', () => {
    const widget = placed()
    const panel  = cardOf(widget, standing(widget)[0]!).element.parentElement!
    const moving = [...panel.classList].filter(name => /transition|duration|ease/u.test(name))
    expect(moving.length).toBeGreaterThan(0)
    expect(moving.every(name => name.startsWith('motion-safe:'))).toBe(true)
  })
})

describe('the corrections widget folds its groups and heads them', () => {
  test('folds a group shut on its name and open again', async () => {
    const widget = placed()
    const toggle = widget.find('section h3 button')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(widget.find('section').findAll('article')).toHaveLength(0)
    await toggle.trigger('click')
    expect(widget.find('section').findAll('article').length).toBeGreaterThan(0)
  })

  test('heads each group with its number and the corrections shown out of its whole', async () => {
    const widget = placed()
    const group  = corrections.GROUPS[0]!
    const head   = widget.find('section div')
    expect(head.text()).toContain('01')
    expect(head.text()).toContain(`${group.corrections.length} of ${group.corrections.length} corrections`)
    expect(head.findAll('span[aria-hidden] span')).toHaveLength(group.corrections.length)
    await keys(widget)[corrections.VERDICTS.indexOf('failed')]!.trigger('click')
    const failed = group.corrections.filter(each => each.verdict === 'failed').length
    const shown  = widget.find('section div')
    expect(shown.text()).toContain(`${failed} of ${group.corrections.length} corrections`)
    expect(shown.findAll('span[aria-hidden] span.opacity-25')).toHaveLength(group.corrections.length - failed)
  })

  test('numbers each group as it stands in the whole under a verdict shown', async () => {
    const widget = placed()
    await keys(widget)[corrections.VERDICTS.indexOf('open')]!.trigger('click')
    const numbered = widget.findAll('section').map(group => [group.attributes('data-group'), group.find('div span').text()])
    expect(numbered).toStrictEqual(numbered.map(([key]) =>
      [key, String(corrections.GROUPS.findIndex(group => group.key === key) + 1).padStart(2, '0')]))
  })
})

describe('the corrections widget moves focus among the row headings', () => {
  test.each([
    ['ArrowDown', 0, 1],
    ['ArrowUp', 2, 1],
    ['Home', 2, 0],
    ['End', 0, -1],
    ['ArrowUp', 0, 0],
    ['ArrowDown', -1, -1]
  ] as const)('answers %s from heading %i by landing on heading %i', async (key, from, to) => {
    const all  = headings(placed())
    const here = all.at(from)
    focused(here)
    await here!.trigger('keydown', { key })
    expect(document.activeElement).toBe(all.at(to)!.element)
  })
})

describe('the corrections widget leaves the other keys to the row heading', () => {
  test.each([['Enter', false], ['ArrowDown', true]] as const)('answers %s with the default held back %s', (key, held) => {
    const press = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
    headings(placed())[0]!.element.dispatchEvent(press)
    expect(press.defaultPrevented).toBe(held)
  })
})

describe('the corrections widget squares and marks rows in view', () => {
  test('opens a correction from its square and names it under the bars', async () => {
    const widget = placed()
    const one    = every.findLast(each => each.verdict !== 'held')!
    const square = widget.get(`a[href="#${one.key}"]`)
    await square.trigger('pointerenter')
    expect(widget.get('p[aria-live]').text()).toContain(one.name)
    await square.trigger('click')
    expect(standing(widget)).toStrictEqual([one.key])
  })

  test('keeps the verdict shown where the square pressed is under it', async () => {
    const widget = placed()
    const one    = every.find(each => each.verdict === 'failed')!
    await keys(widget)[corrections.VERDICTS.indexOf('failed')]!.trigger('click')
    await widget.get(`a[href="#${one.key}"]`).trigger('click')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['failed']))
  })

  test('observes each row the widget shows', () => {
    const observed: string[] = []
    vi.stubGlobal('IntersectionObserver', class {
      disconnect(): void {}
      observe(row: Element): void { observed.push(row.id) }
    })
    placed()
    vi.unstubAllGlobals()
    expect(new Set(observed)).toStrictEqual(new Set(every.map(each => each.key)))
  })

  test('counts the rows in view under the bars as the page reports them', async () => {
    const tell   = observing()
    const widget = placed()
    const one    = corrections.GROUPS[0]!.corrections[0]!
    await tell([{ isIntersecting: true, target: { id: one.key } as Element }])
    expect(widget.get('p[aria-live]').text()).toContain('1 corrections in view')
    await tell([{ isIntersecting: false, target: { id: one.key } as Element }])
    expect(widget.get('p[aria-live]').text()).toContain('0 corrections in view')
  })

  test('shows a correction its verdict hides once its square is pressed', async () => {
    const widget = placed()
    const one    = every.find(each => each.verdict !== 'held')!
    await keys(widget)[corrections.VERDICTS.indexOf('held')]!.trigger('click')
    expect(widget.find(`article[id="${one.key}"]`).exists()).toBe(false)
    await widget.get(`a[href="#${one.key}"]`).trigger('click')
    expect(standing(widget)).toStrictEqual([one.key])
  })
})

