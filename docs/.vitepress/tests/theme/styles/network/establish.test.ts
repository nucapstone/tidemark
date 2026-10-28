import { describe, expect, it } from 'vitest'

import { sheetAt } from '../../../common/sheet/written.ts'

/**
 * The switch's own sheet, as the build reads it.
 */
const SHEET = sheetAt('network/establish.css')

describe('the switch between the ways', () => {
  it('lets no drag of its grip select the words around it', () => {
    expect(SHEET.declaredFor('tm-establish')['user-select']?.values).toStrictEqual(['none'])
  })
})
