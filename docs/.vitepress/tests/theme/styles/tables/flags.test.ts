import { describe, expect, it } from 'vitest'

import { CODES }   from '../../../../lib/shared/holdings.ts'
import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * The sheet the scale of the codes a QARTOD column holds is styled by.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'tables/flags.css')!.css)

describe('the scale of the codes a QARTOD column holds', () => {
  it('takes a color for every code the column holds and for no other', () => {
    expect(Object.keys(SHEET.declaredFor('tm-flags')).filter(name => name.startsWith('--tm-flag-')))
      .toStrictEqual(CODES.map(one => `--tm-flag-${one.code}`))
  })
})

describe('the marks and the card’s top rule', () => {
  it('draws a code by each grading the codes carry and by no other', () => {
    expect(new Set(SHEET.attributes.filter(({ name }) => name === 'data-grading').map(({ value }) => value)))
      .toStrictEqual(new Set(CODES.map(one => one.grading)))
  })
})
