import { describe, expect, it } from 'vitest'

import type { Declared } from '../../../common/sheet/declared.ts'
import { sheetAt }      from '../../../common/sheet/written.ts'

/**
 * The sheet setting every page's prose, as the build reads it.
 */
const SHEET = sheetAt('layout/page.css')

/**
 * Each class a pennant is built from, in a sentence, in the list of sources,
 * and beneath a drawing.
 */
const PENNANT = ['tm-cite-hold', 'tm-cite-cloth', 'tm-cite-number', 'tm-caption-source', 'tm-caption-name']

/**
 * Each declaration of the rules setting a run's pennant in a sentence, leaving
 * out the rule the list of sources sets its entries' pennants by.
 */
const SENTENCE = SHEET.rules.filter(rule => rule.names('tm-cite-hold') && !rule.names('footnote-item')).flatMap(rule => rule.declared)

/**
 * Each declaration of the rule setting the panel of each number after the
 * first in a run, which names it as the one following the number before it.
 */
const PIECED = SHEET.rules
  .filter(rule => rule.names('tm-cite-cloth', 'footnote-ref')
    && rule.selectors.some(selector => selector.some(part => part.type === 'combinator' && part.value === 'next-sibling')))
  .flatMap(rule => rule.declared)

/**
 * Each declaration of every rule naming one of `classes`.
 */
const declarationsOf = (...classes: string[]): Declared[] => SHEET.rules
  .filter(rule => classes.some(named => rule.names(named)))
  .flatMap(rule => rule.declared)

describe('the number a page cites a source by', () => {
  it('stands upright wherever it sits, whatever the words around it are set in', () => {
    const styles = declarationsOf('footnote-ref').filter(one => one.name === 'font-style')
    expect(styles.map(one => one.keyword)).toStrictEqual(['normal'])
  })

  it('clears every rule the reset sets on a superscript, leaving no offset that does nothing', () => {
    const set = declarationsOf('footnote-ref')
    expect([SHEET.declaredFor('footnote-ref').all?.values, set.filter(one => ['position', 'top'].includes(one.name))])
      .toStrictEqual([['unset'], []])
  })

  it('sets its figures by the face’s cap height in its panel, on a line of the face’s own height', () => {
    const number = SHEET.declaredFor('footnote-ref', 'tm-cite-number')
    expect([number['text-box']?.values, number['line-height']?.keyword]).toStrictEqual([['trim-start', 'cap', 'alphabetic'], 'normal'])
  })
})

describe('the pennant a citation flies its number on', () => {
  it('reads every length it is drawn at from the measures the pennant declares', () => {
    expect(declarationsOf(...PENNANT).flatMap(one => one.literals)).toStrictEqual([])
  })

  it('flies each number of a run on a panel of its own, every panel cut to a swallowtail', () => {
    const panel = SHEET.declaredFor('tm-cite-cloth', 'tm-cite-number')
    expect([SHEET.readersOf('--tm-cite-cloth').has('tm-cite-cloth'), panel['clip-path']?.reads, panel.padding?.reads])
      .toStrictEqual([true, ['--tm-pennant-swallowtail'], ['--tm-pennant-inset', '--tm-pennant-pad', '--tm-pennant-cut', '--tm-pennant-pad']])
  })

  it('sets each number after the first of a run in the notch of the one before, a stroke of the page’s ground apart', () => {
    expect(Object.fromEntries(PIECED.map(one => [one.name, one.reads]))).toStrictEqual({
      'clip-path'    : ['--tm-pennant-pieced'],
      'margin-left'  : ['--tm-stroke-1', '--tm-pennant-cut'],
      'padding-left' : ['--tm-pennant-pad', '--tm-pennant-cut']
    })
  })

  it('raises its cloth above the words in a sentence, its box an inline block standing its foot on their baseline', () => {
    expect(SENTENCE.find(one => one.name === 'display')?.types).toStrictEqual(['inline', 'flow-root'])
  })

  it('stands its staff on the words’ baseline in a sentence, spanning the pennant’s box from the cloth’s top', () => {
    const staff = declarationsOf('tm-cite-hold', 'tm-caption-source').filter(one => ['bottom', 'inset', 'top'].includes(one.name))
    expect([SENTENCE.filter(one => ['height', 'vertical-align'].includes(one.name)).map(one => [one.name, one.reads]), staff.map(one => one.values)])
      .toStrictEqual([[['height', ['--tm-pennant-height']]], [['0px', '0px', '0px']]])
  })

  it('keeps one room before its staff and after its swallowtail', () => {
    expect(SHEET.declaredFor('tm-cite-hold').margin?.reads).toStrictEqual(['--tm-pennant-gap'])
  })
})

describe('the number each entry in the list of sources flies', () => {
  it('flies its pennant by the rule a run keeps, cancelling through a negative margin the room it would take ahead of the words', () => {
    expect([SHEET.declaredFor('footnote-item', 'tm-cite-hold')['margin-left']?.reads, SHEET.declaredFor('footnote-item').padding?.reads])
      .toStrictEqual([['--tm-pennant-room'], ['--tm-space-3', '--tm-space-6', '--tm-space-3', '--tm-space-6', '--tm-pennant-room']])
  })

  it('stands its number on the first line’s baseline, its box an inline flex box taking that baseline from the number and its height from the cloth', () => {
    const hold = SHEET.declaredFor('footnote-item', 'tm-cite-hold')
    expect([hold.display?.types, hold.height?.keyword]).toStrictEqual([['inline', 'flex'], 'auto'])
  })

  it('stands every number on one panel, centered, whether it has one figure or two', () => {
    const number = SHEET.declaredFor('footnote-item', 'tm-cite-number')
    expect([number['inline-size']?.reads, number['text-align']?.values]).toStrictEqual([['--tm-pennant-panel'], ['center']])
  })

  it('fills with the hue where a reader jumps to its entry, in the one rule filling a pointed citation', () => {
    const filled = SHEET.rules.filter(rule => rule.statesSetting('background', 'footnote-item', 'tm-cite-number').includes('target'))
    expect(filled.map(rule => [rule.names('footnote-ref', 'a'), rule.reads])).toStrictEqual([[true, ['--tm-page', '--tm-cite']]])
  })
})

describe('the pennant each source beneath a drawing flies', () => {
  it('sets its number and its name at the caption’s height, each as wide as its own width rounded up to a pixel', () => {
    const set = SHEET.declaredFor('tm-caption-source', 'tm-caption-name')
    expect([set.height?.reads, set['inline-size']?.reads, set['padding-top']?.reads])
      .toStrictEqual([['--tm-pennant-caption'], ['--tm-pennant-whole'], ['--tm-pennant-caption-inset']])
  })

  it('parts its number from its name by no seam', () => {
    expect(declarationsOf('tm-caption-source').filter(one => one.name.startsWith('margin'))).toStrictEqual([])
  })
})

describe('the back arrow to the citation a reader followed', () => {
  it('fills with the hue and sets its arrow in the page’s ground, changing nothing that takes room', () => {
    const marked = SHEET.rules.filter(rule => rule.names('footnote-backref'))
      .filter(rule => rule.attributes.some(one => one.name === 'aria-current'))
    expect(marked.flatMap(rule => rule.declared.map(one => [one.name, one.reads])))
      .toStrictEqual([['color', ['--tm-page']], ['background', ['--tm-cite']]])
  })
})
