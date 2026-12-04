// @vitest-environment happy-dom
import { PAUSES }                                  from '@tidemark/kit/drawing'
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }                        from 'vitest'
import { type VNode, h, nextTick }                 from 'vue'

import { CODES }       from '../../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { FlagScale }   from '../../../../../docs/.vitepress/theme/components/tables/flags.tsx'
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
const showing = (scale: VueWrapper): string => scale.get('[aria-live] .tm-stack-now p').text()

/**
 * The stop on the scale for `code`.
 */
const stopOf = (scale: VueWrapper, code: number): Omit<DOMWrapper<Element>, 'exists'> =>
  scale.get(`button[aria-label^="${code},"]`)

describe('the scale of the codes a QARTOD column holds', () => {
  test('groups the codes by what each says of a reading, the graded ones first, in the order of the codes', () => {
    const scale = placed()
    expect(scale.findAll('[role=group] > [data-grading]').map(group => [
      group.get('p').text(),
      group.findAll('button').map(stop => stop.attributes('aria-label'))
    ])).toStrictEqual([
      ['Graded by a test', ['1, Good', '3, Suspect', '4, Fail']],
      ['Not graded', ['2, Unknown']],
      ['No reading', ['9, Missing']]
    ])
  })

  test('marks each code with its number and its word, drawn by what the code says of a reading', () => {
    const scale = placed()
    expect(scale.findAll('button').map(stop => [
      stop.get('span').text(),
      stop.get('span + span').text(),
      stop.get('[data-grading]').attributes('data-grading')
    ])).toStrictEqual([
      ['1', 'Good', 'graded'], ['3', 'Suspect', 'graded'], ['4', 'Fail', 'graded'],
      ['2', 'Unknown', 'ungraded'], ['9', 'Missing', 'missing']
    ])
  })

  test('names each stop by the number and the word it shows, parted as a reader hears them', () => {
    expect(placed().findAll('button').map(stop => [stop.text(), stop.attributes('aria-label')]))
      .toStrictEqual([['1 Good', '1, Good'], ['3 Suspect', '3, Suspect'], ['4 Fail', '4, Fail'],
        ['2 Unknown', '2, Unknown'], ['9 Missing', '9, Missing']])
  })

  test('runs the band beneath the graded codes through each one’s color, from Pass to Fail', () => {
    expect(placed().get('[role=group] > [data-grading="graded"]').attributes('style'))
      .toContain('--tm-band: linear-gradient(90deg, var(--tm-celadon), var(--tm-eureka), var(--tm-apricot))')
  })
})

describe('the card beneath the scale', () => {
  test('opens on the first code, sets every code in its stack, and leaves the rest inert', async () => {
    const scale = placed()
    await nextTick()
    expect(scale.findAll('[aria-live] .tm-stack-layer').map(layer => [
      layer.get('p').text(),
      layer.attributes('inert')
    ])).toStrictEqual([
      ['1 Good', undefined], ['2 Unknown', ''], ['3 Suspect', ''], ['4 Fail', ''], ['9 Missing', '']
    ])
  })

  test('sets each code as an entry, its mark beside its number and word, over the manual’s own name for every code', () => {
    const scale = placed()
    expect(scale.findAll('.tm-stack-layer > div').map(entry => [
      entry.get('[data-grading]').attributes('data-grading'),
      entry.get('p').text(),
      entry.get('p + p').text()
    ])).toStrictEqual(CODES.map(one => [
      one.grading, `${one.code} ${one.meaning}`, `In the manual: ${one.manual}`
    ]))
  })

  test('reads each code it comes to show out to a screen reader once the reader pauses', () => {
    expect(placed().get('[aria-live]').attributes('aria-live')).toBe('polite')
  })

  test('sets out each code’s definition as the manual words it', () => {
    expect(placed().findAll('.tm-stack-layer p + p + p').map(says => says.text()))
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
    const card = scale.get('[aria-live]')
    expect([
      stopOf(scale, 9).attributes('aria-pressed'),
      stopOf(scale, 9).classes('shadow-picked'),
      showing(scale),
      card.attributes('data-grading'),
      card.attributes('style')
    ]).toStrictEqual(['true', true, '9 Missing', 'missing', '--tm-hue: var(--tm-quiet);'])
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
      [...scale.get('figure').element.children].map(child => [child.tagName.toLowerCase(), child.getAttribute('role')]),
      scale.get('figcaption').text(),
      scale.get('details').text().includes('every code')
    ]).toStrictEqual([[['div', 'group'], ['div', null], ['figcaption', null]], 'beforeafter', true])
  })
})

describe('the colors and the marks the codes take', () => {
  test('sets Pass in the success state, Suspect in the warning, Fail in the critical, and the rest in the quiet ink', () => {
    expect(Object.fromEntries(placed().findAll('button').map(stop => [stop.attributes('aria-label')!.split(',')[0], stop.attributes('style')])))
      .toStrictEqual({
        1 : '--tm-hue: var(--tm-celadon);',
        2 : '--tm-hue: var(--tm-quiet);',
        3 : '--tm-hue: var(--tm-eureka);',
        4 : '--tm-hue: var(--tm-apricot);',
        9 : '--tm-hue: var(--tm-quiet);'
      })
  })

  test.each([
    { code: 1, rule: ['before:bg-hue'] },
    { code: 2, rule: ['before:border-y-2', 'before:border-hue'] },
    { code: 9, rule: ['before:border-y-2', 'before:border-hue', 'before:stripes-1.5/5'] }
  ])('draws the card’s top rule for code $code as its mark is drawn', async ({ code, rule }) => {
    const scale = placed()
    await stopOf(scale, code).trigger('click')
    expect(scale.get('[aria-live]').classes().filter(name => /^before:(?:bg|border|stripes)/u.test(name))).toStrictEqual(rule)
  })

  test('draws every code’s mark as a disc, a ring, or a striped ring by what the code says of a reading', () => {
    const drawn = { graded: ['bg-hue'], missing: ['inset-ring-hue', 'stripes-1.25/3.5'], ungraded: ['inset-ring-hue'] }
    const marks = placed().findAll('button [data-grading]')
    expect(marks.map(mark => mark.classes().filter(name => /^(?:bg-hue|inset-ring-hue|stripes-)/u.test(name))))
      .toStrictEqual(marks.map(mark => drawn[mark.attributes('data-grading') as keyof typeof drawn]))
    expect(new Set(marks.map(mark => mark.attributes('data-grading')))).toStrictEqual(new Set(CODES.map(one => one.grading)))
  })
})
