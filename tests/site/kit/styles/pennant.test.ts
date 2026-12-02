import { describe, expect, it } from 'vitest'

import type { Declared } from '../../common/sheet/declared.ts'
import { sheetAt }       from '../../common/sheet/written.ts'

/**
 * The kit's sheet holding the pennant a citation flies its number on, as the
 * build reads it.
 */
const SHEET = sheetAt('pennant.css')

/**
 * Each class the pennant is built from, wherever it flies.
 */
const PENNANT = [
  'tm-pennant', 'tm-pennant-flown', 'tm-pennant-listed', 'tm-pennant-cloth', 'tm-pennant-figure',
  'tm-pennant-named', 'tm-pennant-name'
]

/**
 * The rule setting each panel on the cloth, and the rule setting each panel
 * after the first, in the order the sheet sets them.
 */
const [PANEL, PIECED] = SHEET.rules.filter(rule => rule.names('tm-pennant-cloth', 'tm-pennant-figure'))

/**
 * Every rule whose selector matches the element a reader jumps to.
 */
const TARGETED = SHEET.rules.filter(rule => rule.selectors.some(selector => selector.some(part => part.type === 'pseudo-class' && part.kind === 'target')))

/**
 * Each declaration of the rule setting a pennant flown among words.
 */
const FLOWN = SHEET.declaredFor('tm-pennant-flown')

/**
 * The rule setting the pennant opening an entry in the list of sources, and the
 * rule putting out the staff it would fly from, in the order the sheet sets them.
 */
const [LISTED, STAFFLESS] = SHEET.rules.filter(rule => rule.names('tm-pennant-listed') && !rule.names('tm-pennant-figure'))

/**
 * Each declaration of every rule naming one of `classes`.
 */
const declarationsOf = (...classes: string[]): Declared[] => SHEET.rules
  .filter(rule => classes.some(named => rule.names(named)))
  .flatMap(rule => rule.declared)

describe('the pennant a citation flies its number on', () => {
  it('reads every length it is drawn at from the measures the pennant declares', () => {
    expect(declarationsOf(...PENNANT).flatMap(one => one.literals)).toStrictEqual([])
  })

  it('sets its figures by the face’s cap height in their panel, on a line of the face’s own height', () => {
    const figure = SHEET.declaredFor('tm-pennant', 'tm-pennant-figure')
    expect([figure['text-box']?.values, figure['line-height']?.keyword]).toStrictEqual([['trim-start', 'cap', 'alphabetic'], 'normal'])
  })

  it('flies each figure of a run on a panel of its own, every panel cut to a swallowtail', () => {
    const panel = PANEL!.setting
    expect([panel['clip-path']?.reads, panel.padding?.reads, panel.background?.reads]).toStrictEqual([
      ['--tm-pennant-swallowtail'], ['--tm-pennant-inset', '--tm-pennant-pad', '--tm-pennant-cut', '--tm-pennant-pad'],
      ['--tm-cite-cloth']
    ])
  })

  it('sets each figure after the first of a run in the notch of the one before, a stroke of the page’s ground apart', () => {
    expect(Object.fromEntries(PIECED!.declared.map(one => [one.name, one.reads]))).toStrictEqual({
      'clip-path'    : ['--tm-pennant-pieced'],
      'margin-left'  : ['--tm-stroke-1', '--tm-pennant-cut'],
      'padding-left' : ['--tm-pennant-pad', '--tm-pennant-cut']
    })
  })

  it('raises its cloth above the words in a sentence, its box an inline block standing its foot on their baseline', () => {
    expect([FLOWN.display?.types, FLOWN.height?.reads, FLOWN.margin?.reads])
      .toStrictEqual([['inline', 'flow-root'], ['--tm-pennant-height'], ['--tm-pennant-gap']])
  })

  it('stands its staff along the left edge of the pennant’s box, spanning it', () => {
    const staff = declarationsOf('tm-pennant').filter(one => one.name === 'inset')
    expect(staff.map(one => one.values)).toStrictEqual([['0px', '0px', '0px']])
  })
})

describe('the pennant opening each entry in the list of sources', () => {
  it('cancels through a negative margin the room it would take ahead of the entry’s words', () => {
    expect(SHEET.declaredFor('tm-pennant-listed')['margin-left']?.reads).toStrictEqual(['--tm-pennant-room'])
  })

  it('stands at the top of the entry’s first line, its box an inline flex box taking its height from the cloth', () => {
    const set = LISTED!.setting
    expect([set.display?.types, set.height?.keyword, set['vertical-align']?.values])
      .toStrictEqual([['inline', 'flex'], 'auto', ['top']])
  })

  it('flies from the one staff the list stands on, at the height a named source beneath a drawing flies at', () => {
    const { '--tm-pennant-hoist': hoist, '--tm-pennant-inset': inset, '--tm-pennant-size': size } = LISTED!.setting
    expect([hoist?.reads, inset?.reads, size?.reads, STAFFLESS!.setting.display?.values])
      .toStrictEqual([['--tm-pennant-caption'], ['--tm-pennant-caption-inset'], ['--tm-text-11.2'], ['none']])
  })

  it('stands every figure on one panel, centered, whether it has one digit or two', () => {
    const figure = SHEET.declaredFor('tm-pennant-listed', 'tm-pennant-figure')
    expect([figure['inline-size']?.reads, figure['text-align']?.values]).toStrictEqual([['--tm-pennant-panel'], ['center']])
  })

  it('fills with the hue where a reader jumps to its entry, in the one rule filling a pointed figure', () => {
    expect(TARGETED.map(rule => [rule.names('tm-pennant-filled'), rule.statesSetting('background', 'tm-pennant-figure'), rule.reads]))
      .toStrictEqual([[true, ['hover', 'focus-visible'], ['--tm-page', '--tm-cite']]])
  })
})

describe('the pennant each source beneath a drawing flies', () => {
  it('sets its figure and its name at the caption’s height, each as wide as its own width rounded up to a pixel', () => {
    const set = SHEET.declaredFor('tm-pennant-named', 'tm-pennant-name')
    expect([set.height?.reads, set['inline-size']?.reads, set['padding-top']?.reads])
      .toStrictEqual([['--tm-pennant-caption'], ['--tm-pennant-whole'], ['--tm-pennant-caption-inset']])
  })

  it('parts its figure from its name by no seam', () => {
    expect(declarationsOf('tm-pennant-named').filter(one => one.name.startsWith('margin'))).toStrictEqual([])
  })
})
