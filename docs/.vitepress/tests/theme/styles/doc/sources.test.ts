import { describe, expect, it } from 'vitest'

import type { Declared } from '../../../common/sheet/declared.ts'
import { sheetAt }      from '../../../common/sheet/written.ts'

/**
 * The sheet setting the list of sources and the line of sources beneath a
 * drawing, as the build reads it.
 */
const SHEET = sheetAt('doc/sources.css')

/**
 * Each declaration of every rule naming `named`.
 */
const declarationsOf = (named: string): Declared[] => SHEET.rules
  .filter(rule => rule.names(named))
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
})

describe('an entry in the list of sources', () => {
  it('stands its words past the room its pennant flies in, set out into the margin by the wash’s own room', () => {
    expect(SHEET.declaredFor('footnote-item').padding?.reads)
      .toStrictEqual(['--tm-space-3', '--tm-space-6', '--tm-space-3', '--tm-space-6', '--tm-pennant-room'])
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
