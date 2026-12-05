// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'

import * as corrections                       from '../../../../../docs/.vitepress/lib/shared/findings/corrections.ts'
import { Corrections }                        from '../../../../../docs/.vitepress/theme/components/findings/corrections.tsx'
import { optionsIn, pick, pickedIn, pressOn } from '../../../common/harness/controls.ts'
import { test }                               from '../../../common/harness/mounting.ts'

vi.mock('vitepress', async original => ({ ...await original<object>(), withBase: (path: string) => `/under${path}` }))

/**
 * The widget on the page, so the focus can move among its options.
 */
const placed = (): VueWrapper => mount(Corrections, { attachTo: document.body })

/**
 * The verdict each fold the widget shows carries.
 */
const verdicts = (widget: VueWrapper): string[] =>
  widget.findAll('details[data-verdict]').map(fold => fold.attributes('data-verdict')!)

describe('the corrections widget', () => {
  test('opens on every correction, each under its group', () => {
    const widget = placed()
    expect(widget.findAll('section').map(group => group.find('h3').text()))
      .toStrictEqual(corrections.GROUPS.map(group => group.name))
    expect(verdicts(widget)).toHaveLength(corrections.counts().all)
  })

  test('counts each verdict beside its option, all first', () => {
    const counted = corrections.counts()
    expect(optionsIn(placed()).map(option => option.text())).toStrictEqual([
      `All ${counted.all}`,
      `Failed ${counted.failed}`,
      `Still open ${counted.open}`,
      `No verdict ${counted.none}`
    ])
  })

  test.each([
    ['Failed', 'failed', 1],
    ['Still open', 'open', 2],
    ['No verdict', 'none', 3]
  ] as const)('shows %s alone from the pointer', async (_, verdict, at) => {
    const widget = placed()
    await pick(optionsIn(widget)[at]!)
    expect(new Set(verdicts(widget))).toStrictEqual(new Set([verdict]))
    expect(verdicts(widget)).toHaveLength(corrections.counts()[verdict])
  })

  test('walks the verdicts from the keyboard, End reaching the last and Home returning to all', async () => {
    const widget = placed()
    await pressOn(widget, 'End')
    expect(pickedIn(widget).text()).toContain('No verdict')
    expect(new Set(verdicts(widget))).toStrictEqual(new Set(['none']))
    await pressOn(widget, 'Home')
    expect(pickedIn(widget).text()).toContain('All')
    expect(verdicts(widget)).toHaveLength(corrections.counts().all)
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

  test('links a held correction to its issue without restating it', () => {
    const one = every.find(each => each.verdict === 'held')!
    const text = foldOf(one.name)
    expect(text).not.toContain(one.found)
    expect(text).toContain('The issue carrying it')
  })
})

describe('what the corrections widget links', () => {
  test('links each study to the note the page lists it under, and each correction carrying one to its issue', () => {
    const widget = placed()
    expect(widget.findAll('a[href*="#footnote-"]').map(link => link.attributes('href')))
      .toContain('/under/findings/corrections#footnote-baranes2026')
    expect(widget.findAll('a[href*="/issues/"]').length)
      .toBe(corrections.GROUPS.flatMap(group => group.corrections).filter(each => each.link).length)
  })

  test('folds the page’s table shut beneath the folds where the page sets one', () => {
    const widget = mount(Corrections, { slots: { default: () => 'table' } })
    expect(widget.find('details.tm-values').exists()).toBe(true)
  })
})
