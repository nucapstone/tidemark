import { describe, expect, it } from 'vitest'

import { sheetAt } from '../../../common/sheet/written.ts'

/**
 * The sheet setting every page's prose, as the build reads it.
 */
const SHEET = sheetAt('layout/page.css')

describe('the number a page cites a source by', () => {
  it('stands upright wherever it sits, whatever the words around it are set in', () => {
    const styles = SHEET.rules.filter(rule => rule.names('footnote-ref'))
      .flatMap(rule => rule.declared.filter(one => one.name === 'font-style'))
    expect(styles.map(one => one.keyword)).toStrictEqual(['normal'])
  })
})

describe('the number each entry in the list of sources flies', () => {
  it('hangs ahead of the entry’s words from an inline of no width, the pennant floated against its edge', () => {
    expect([SHEET.declaredFor('tm-cite-slot').width?.values, SHEET.declaredFor('tm-cite-slot', 'tm-cite-hold').float?.values])
      .toStrictEqual([['0px'], ['right']])
  })

  it('fills with the hue where a reader jumps to its entry, in the one rule filling a pointed citation', () => {
    const filled = SHEET.rules.filter(rule => rule.statesSetting('background', 'footnote-item', 'tm-cite-number').includes('target'))
    expect(filled.map(rule => [rule.names('footnote-ref', 'a'), rule.reads])).toStrictEqual([[true, ['--tm-page', '--tm-cite']]])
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
