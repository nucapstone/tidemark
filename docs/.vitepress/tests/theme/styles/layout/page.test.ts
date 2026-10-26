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
