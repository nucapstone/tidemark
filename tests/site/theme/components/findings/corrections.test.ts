// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'

import * as corrections                       from '../../../../../docs/.vitepress/lib/shared/findings/corrections.ts'
import { Corrections }                        from '../../../../../docs/.vitepress/theme/components/findings/corrections.tsx'
import { observing, test }                    from '../../../common/harness/mounting.ts'

vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => `/under${path}` }))

/**
 * The widget on the page, so the focus can move among its bars.
 */
const placed = (): VueWrapper => mount(Corrections, { attachTo: document.body })

/**
 * The verdict each row the widget shows carries.
 */
const verdicts = (widget: VueWrapper): string[] =>
  widget.findAll('details[data-verdict]').map(row => row.attributes('data-verdict')!)

/**
 * The bar keys in the order the page sets them, one for each verdict.
 */
const keys = (widget: VueWrapper): DOMWrapper<Element>[] => widget.findAll('button[aria-pressed]')

describe('the corrections widget', () => {
  test('opens on every correction, each under its group, shut', () => {
    const widget = placed()
    expect(widget.findAll('section').map(group => group.find('h3').text()))
      .toStrictEqual(corrections.GROUPS.map(group => group.name))
    expect(verdicts(widget)).toHaveLength(corrections.counts().all)
    expect(widget.findAll('details[open]')).toHaveLength(0)
  })

  test('sets a bar for each verdict, counting its corrections', () => {
    const counted = corrections.counts()
    expect(keys(placed()).map(key => key.attributes('aria-label'))).toStrictEqual(
      corrections.VERDICTS.map(verdict => `${corrections.WORDS[verdict]}, ${counted[verdict]} corrections`)
    )
  })

  test.each(corrections.VERDICTS.map((verdict, at) => [verdict, at] as const))('shows %s alone on a press', async (verdict, at) => {
    const widget = placed()
    await keys(widget)[at]!.trigger('click')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set([verdict]))
    expect(verdicts(widget)).toHaveLength(corrections.counts()[verdict])
    await keys(widget)[at]!.trigger('click')
    expect(verdicts(widget)).toHaveLength(corrections.counts().all)
  })

  test('adds a verdict on a Command press and removes it on a second', async () => {
    const widget = placed()
    await keys(widget)[0]!.trigger('click')
    await keys(widget)[1]!.trigger('click', { metaKey: true })
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['failed', 'open']))
    await keys(widget)[0]!.trigger('click', { ctrlKey: true })
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['open']))
  })

})

describe('the corrections widget presses its bars', () => {
  test('replaces the verdict shown with another on a plain press', async () => {
    const widget = placed()
    await keys(widget)[0]!.trigger('click')
    await keys(widget)[1]!.trigger('click')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['open']))
  })

  test('collapses several verdicts to the one pressed on a plain press', async () => {
    const widget = placed()
    await keys(widget)[0]!.trigger('click')
    await keys(widget)[1]!.trigger('click', { metaKey: true })
    await keys(widget)[1]!.trigger('click')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['open']))
  })

  test('adds a verdict on the space key as a Command press does', async () => {
    const widget = placed()
    await keys(widget)[0]!.trigger('click')
    await keys(widget)[2]!.trigger('keydown', { key: ' ' })
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['failed', 'none']))
  })
})

describe('the corrections widget folds and squares', () => {
  test('opens every row on Expand all and shuts every row on Collapse all', async () => {
    const widget = placed()
    const [expand, collapse] = widget.findAll('button.tm-button')
    await expand!.trigger('click')
    expect(widget.findAll('details[open]')).toHaveLength(corrections.counts().all)
    await collapse!.trigger('click')
    expect(widget.findAll('details[open]')).toHaveLength(0)
  })

  test('folds a group shut on its name and open again', async () => {
    const widget = placed()
    const toggle = widget.find('section h3 button')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(widget.find('section').findAll('details')).toHaveLength(0)
    await toggle.trigger('click')
    expect(widget.find('section').findAll('details').length).toBeGreaterThan(0)
  })

  test('opens a correction from its square and names it under the bars', async () => {
    const widget = placed()
    const one    = corrections.GROUPS[0]!.corrections[0]!
    const square = widget.get(`a[href="#${one.key}"]`)
    await square.trigger('pointerenter')
    expect(widget.get('p[aria-live]').text()).toContain(one.name)
    await square.trigger('click')
    expect(widget.get(`details[id="${one.key}"]`).attributes('open')).toBeDefined()
  })

})

describe('the corrections widget reaches rows and marks those in view', () => {
  test('keeps the verdicts shown where the square pressed is under one of them', async () => {
    const widget = placed()
    const one    = corrections.GROUPS[0]!.corrections.find(each => each.verdict === 'failed')!
    await keys(widget)[corrections.VERDICTS.indexOf('failed')]!.trigger('click')
    await widget.get(`a[href="#${one.key}"]`).trigger('click')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['failed']))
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

  test('shows a correction its bar hides once its square is pressed', async () => {
    const widget = placed()
    const one    = corrections.GROUPS[0]!.corrections.find(each => each.verdict !== 'held')!
    await keys(widget)[corrections.VERDICTS.indexOf('held')]!.trigger('click')
    expect(widget.find(`details[id="${one.key}"]`).exists()).toBe(false)
    await widget.get(`a[href="#${one.key}"]`).trigger('click')
    expect(widget.get(`details[id="${one.key}"]`).attributes('open')).toBeDefined()
  })
})

const every = corrections.GROUPS.flatMap(group => group.corrections)

/**
 * The text of the fold carrying the correction named `name`.
 */
const foldOf = (name: string): string =>
  placed().findAll('details').find(fold => fold.find('summary').text().includes(name))!.text()

describe('what a correction fold holds', () => {
  test('sets out what was asked, tried, why, found, and the shipped figures', () => {
    const one = every.filter(each => each.figures.length > 0).find(each => each.verdict !== 'held')!
    const text = foldOf(one.name)
    for (const part of [one.question, one.tried, one.why, one.found, ...one.figures]) expect(text).toContain(part)
  })

  test('sets out each shipped figure of a correction carrying several', () => {
    const one = every.filter(each => each.verdict !== 'held').find(each => each.figures.length > 1)!
    const fold = placed().findAll('details').find(each => each.find('summary').text().includes(one.name))!
    expect(fold.findAll('span').filter(label => label.text() === 'Shipped')).toHaveLength(one.figures.length)
  })

  test('links a held correction to its issue without restating it', () => {
    const one = every.find(each => each.verdict === 'held')!
    const text = foldOf(one.name)
    expect(text).not.toContain(one.found)
    for (const label of ['Why', 'What we tried', 'Shipped', 'Answer']) expect(text).not.toContain(label)
    expect(text).toContain('The issue carrying it')
  })
})

describe('what the corrections widget links', () => {
  test('links each study to the note the page lists it under, and each correction carrying one to its issue', () => {
    const widget = placed()
    expect(widget.findAll('a[href*="#footnote-"]').map(link => link.attributes('href')))
      .toContain('/under/findings/corrections#footnote-baranes2026')
    expect(widget.findAll('a[href*="/issues/"]').length)
      .toBe(every.filter(each => each.link).length)
  })

  test('folds the page’s table shut beneath the folds where the page sets one', () => {
    const widget = mount(Corrections, { slots: { default: () => 'table' } })
    expect(widget.find('details.tm-values').exists()).toBe(true)
  })
})
