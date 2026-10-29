// @vitest-environment happy-dom
import { PAUSES }                                  from '@tidemark/kit/drawing'
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }                        from 'vitest'
import { type VNode, h }                           from 'vue'

import { CODES }       from '../../../../lib/shared/data/holdings.ts'
import { FlagScale }   from '../../../../theme/components/tables/flags.ts'
import { after, test } from '../../../common/harness/mounting.ts'

/**
 * The region's own words, the line naming the columns that hold the codes, the
 * table of the codes, and the manual's citation.
 */
const WORDS = (): VNode[] => [h('p', 'before'), h('table', 'every code'), h('p', 'after')]

/**
 * The scale on the page over the region's words.
 */
const placed = (): VueWrapper => mount(FlagScale, { attachTo: document.body, slots: { default: WORDS } })

/**
 * The headword of the entry the card shows.
 */
const showing = (scale: VueWrapper): string => scale.get('.tm-flags-card .tm-stack-now .tm-flags-term').text()

/**
 * The stop on the scale for `code`.
 */
const stopOf = (scale: VueWrapper, code: number): Omit<DOMWrapper<Element>, 'exists'> =>
  scale.get(`.tm-flags-stop[aria-label^="${code},"]`)

describe('the scale of the codes a QARTOD column holds', () => {
  test('groups the codes by what each says of a reading, the graded ones first, in the order of the codes', () => {
    const scale = placed()
    expect(scale.findAll('.tm-flags-group').map(group => [
      group.get('.tm-flags-label').text(),
      group.findAll('.tm-flags-stop').map(stop => stop.attributes('aria-label'))
    ])).toStrictEqual([
      ['Graded by a test', ['1, Good', '3, Suspect', '4, Fail']],
      ['Not graded', ['2, Unknown']],
      ['No reading', ['9, Missing']]
    ])
  })

  test('marks each code with its number and its word, drawn by what the code says of a reading', () => {
    const scale = placed()
    expect(scale.findAll('.tm-flags-stop').map(stop => [
      stop.get('.tm-flags-numeral').text(),
      stop.get('.tm-flags-word').text(),
      stop.get('.tm-flags-mark').attributes('data-grading')
    ])).toStrictEqual([
      ['1', 'Good', 'graded'], ['3', 'Suspect', 'graded'], ['4', 'Fail', 'graded'],
      ['2', 'Unknown', 'ungraded'], ['9', 'Missing', 'missing']
    ])
  })

  test('names each stop by the number and the word it shows, parted as a reader hears them', () => {
    expect(placed().findAll('.tm-flags-stop').map(stop => [stop.text(), stop.attributes('aria-label')]))
      .toStrictEqual([['1 Good', '1, Good'], ['3 Suspect', '3, Suspect'], ['4 Fail', '4, Fail'],
        ['2 Unknown', '2, Unknown'], ['9 Missing', '9, Missing']])
  })

  test('runs the band beneath the graded codes through each one’s color, from Pass to Fail', () => {
    expect(placed().get('.tm-flags-group[data-grading="graded"]').attributes('style'))
      .toContain('--tm-flags-band: linear-gradient(90deg, var(--tm-flag-1), var(--tm-flag-3), var(--tm-flag-4))')
  })
})

describe('the card beneath the scale', () => {
  test('opens on the first code, sets every code in its stack, and leaves every other one inert', () => {
    const scale = placed()
    expect(scale.findAll('.tm-flags-card .tm-stack-layer').map(layer => [
      layer.get('.tm-flags-term').text(),
      layer.attributes('inert')
    ])).toStrictEqual([
      ['1 Good', undefined], ['2 Unknown', ''], ['3 Suspect', ''], ['4 Fail', ''], ['9 Missing', '']
    ])
  })

  test('sets each code as an entry, its mark beside its number and word, over the manual’s own name for every code', () => {
    const scale = placed()
    expect(scale.findAll('.tm-flags-entry').map(entry => [
      entry.get('.tm-flags-mark').attributes('data-grading'),
      entry.get('.tm-flags-term').text(),
      entry.get('.tm-flags-name').text()
    ])).toStrictEqual(CODES.map(one => [
      one.grading, `${one.code} ${one.meaning}`, `In the manual: ${one.manual}`
    ]))
  })

  test('reads each code it comes to show out to a screen reader once the reader pauses', () => {
    expect(placed().get('.tm-flags-card').attributes('aria-live')).toBe('polite')
  })

  test('sets out each code’s definition as the manual words it', () => {
    expect(placed().findAll('.tm-flags-says').map(says => says.text()))
      .toStrictEqual(CODES.map(one => one.says))
  })
})

describe('reaching a code on the scale', () => {
  test.each(CODES.slice(1))('shows $code while a reader points at it, then lets it go a beat after they leave', async one => {
    const scale = placed()
    await stopOf(scale, one.code).trigger('pointerenter')
    const pointed = showing(scale)
    await stopOf(scale, one.code).trigger('pointerleave')
    await after(PAUSES.reach)
    expect([pointed, showing(scale)]).toStrictEqual([`${one.code} ${one.meaning}`, '1 Good'])
  })

  test('keeps the code a reader presses, ringing its stop and drawing the card’s top rule by it', async () => {
    const scale = placed()
    await stopOf(scale, 9).trigger('click')
    const card = scale.get('.tm-flags-card')
    expect([
      stopOf(scale, 9).attributes('aria-pressed'),
      stopOf(scale, 9).classes('tm-flags-shown'),
      showing(scale),
      card.attributes('data-grading'),
      card.attributes('style')
    ]).toStrictEqual(['true', true, '9 Missing', 'missing', '--tm-flag: var(--tm-flag-9);'])
  })

  test('shows the code the keyboard’s focus rests on', async () => {
    const scale = placed()
    await stopOf(scale, 4).trigger('focus')
    expect(showing(scale)).toBe('4 Fail')
  })
})

describe('the scale in its region', () => {
  test('sets the region’s words beneath the card and folds the table shut beneath the scale', () => {
    const scale = placed()
    expect([
      [...scale.get('.tm-flags-figure').element.children].map(child => child.classList[0]),
      scale.get('.tm-flags-foot').text(),
      scale.get('details').text().includes('every code')
    ]).toStrictEqual([['tm-flags-scale', 'tm-stack', 'tm-flags-foot'], 'beforeafter', true])
  })
})
