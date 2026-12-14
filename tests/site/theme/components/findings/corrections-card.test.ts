// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'

import * as corrections    from '../../../../../docs/.vitepress/lib/shared/findings/corrections.ts'
import { Corrections }     from '../../../../../docs/.vitepress/theme/components/findings/corrections.tsx'
import { test }            from '../../../common/harness/mounting.ts'

vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => `/under${path}` }))

const every = corrections.GROUPS.flatMap(group => group.corrections)

/**
 * The widget on the page.
 */
const placed = (): VueWrapper => mount(Corrections, { attachTo: document.body })

/**
 * The card of the correction `key`.
 */
const cardOf = (widget: VueWrapper, key: string): DOMWrapper<Element> => widget.find(`[id="${key}-card"]`)

/**
 * The text of the card carrying the correction named `name`.
 */
const cardNamed = (name: string): string => {
  const widget = placed()
  const one    = every.find(each => each.name === name)!
  return cardOf(widget, one.key).text()
}

describe('what an open card holds', () => {
  const told = every.filter(each => each.figures.length > 1).find(each => each.verdict !== 'held')!

  test('sets the question, the answer, and each shipped figure on the page and why and what was tried in the margin', () => {
    const widget = placed()
    const card   = cardOf(widget, told.key)
    for (const part of [told.question, told.found, told.why, told.tried, ...told.figures]) expect(card.text()).toContain(part)
    expect(card.findAll('ol li')).toHaveLength(told.figures.length)
  })

  test('writes the verdict and what it means at the top of the margin', () => {
    const text = cardOf(placed(), told.key).text()
    expect(text).toContain(corrections.WORDS[told.verdict])
    expect(text).toContain(corrections.MEANINGS[told.verdict])
  })

  test('drops the question and answer from the heading of the row standing open', () => {
    const widget  = placed()
    const one     = corrections.leading(corrections.GROUPS)!
    const folded  = every[1]!
    const heading = (key: string): string => widget.get(`[id="${key}-heading"]`).text()
    expect(heading(one.key)).not.toContain(one.question)
    expect(heading(one.key)).not.toContain(one.found)
    expect(heading(folded.key)).toContain(folded.question)
  })

  test('keeps the question in the heading of a held row standing open', async () => {
    const widget = placed()
    const one    = every.find(each => each.verdict === 'held')!
    await widget.get(`[id="${one.key}-heading"]`).trigger('click')
    expect(widget.get(`[id="${one.key}-heading"]`).text()).toContain(one.question)
  })

  test('links a held correction to its issue without restating it', () => {
    const one  = every.find(each => each.verdict === 'held')!
    const text = cardNamed(one.name)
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

  test('folds the page’s table shut beneath the rows where the page sets one', () => {
    const widget = mount(Corrections, { slots: { default: () => 'table' } })
    expect(widget.find('details.tm-values').exists()).toBe(true)
  })
})
