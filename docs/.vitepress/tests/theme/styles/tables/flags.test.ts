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

  it('sets Pass in the success state, Suspect in the warning, Fail in the critical, and the rest in the quiet ink', () => {
    expect(Object.entries(SHEET.declaredFor('tm-flags'))
      .filter(([name]) => name.startsWith('--tm-flag-'))
      .map(([name, declared]) => [name, declared.reads]))
      .toStrictEqual([
        ['--tm-flag-1', ['--tm-celadon']], ['--tm-flag-2', ['--tm-quiet']], ['--tm-flag-3', ['--tm-eureka']],
        ['--tm-flag-4', ['--tm-apricot']], ['--tm-flag-9', ['--tm-quiet']]
      ])
  })
})

describe('the card’s top rule', () => {
  it('draws two lines where no test graded the reading, and hatches between them where there is no reading', () => {
    expect(SHEET.rules.filter(rule => rule.names('tm-flags-card'))
      .filter(rule => rule.attributes.length > 0)
      .map(rule => [
        rule.attributes.map(({ value }) => value),
        rule.lacked.map(({ value }) => value),
        rule.declared.map(({ name, reads }) => [name, reads])
      ]))
      .toStrictEqual([
        [['graded'], ['graded'], [['border-block', ['--tm-flag']], ['background', []]]],
        [['missing'], [], [['background', ['--tm-flag']]]]
      ])
  })
})

describe('the marks and the card’s top rule', () => {
  it('draws a code by each grading the codes carry and by no other', () => {
    expect(new Set(SHEET.attributes.filter(({ name }) => name === 'data-grading').map(({ value }) => value)))
      .toStrictEqual(new Set(CODES.map(one => one.grading)))
  })
})
