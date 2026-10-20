import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * The Station Catalog's own sheet, as the build reads it.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'catalog/catalog.css')!.css)

describe('the card’s foot', () => {
  it('keeps each reading the room of two lines, and of three under 40rem, where a long value wraps onto a third', () => {
    const under = SHEET.media.filter(rule => rule.widths.includes('40rem'))
      .flatMap(({ rules }) => rules.filter(rule => rule.names('tm-catalog-reading-line')))
    expect([SHEET.unqueried.declaredFor('tm-catalog-reading-line')['min-height']?.values,
      under.flatMap(rule => rule.declared).find(one => one.name === 'min-height')?.values])
      .toStrictEqual([['2lh', '4px'], ['3lh', '8px']])
  })

  it('sets a gauge’s name in the compact card on one line, cut short, so no reading stands taller than the line at rest', () => {
    const name = SHEET.declaredFor('tm-catalog-aside', 'tm-catalog-foot', 'tm-catalog-town-name')
    expect([name['white-space']?.values, name['text-overflow']?.values]).toStrictEqual([['nowrap'], ['ellipsis']])
  })
})
