import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * The sheet the team's disks are styled by.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'front/team.css')!.css)

/**
 * Every state in which the sheet sets `property` on the part `role` of an
 * author's link.
 */
const statesFor = (property: string, role: string): string[] =>
  SHEET.rules.flatMap(rule => rule.statesSetting(property, 'tm-disk-author', role))

describe('the authors’ names round the team’s disk', () => {
  it('turn the partners’ hover hue under the pointer or the keyboard', () => {
    const partner = SHEET.declaredFor('tm-team-partner', 'tm-disk-partner').fill?.reads
    expect(partner).toHaveLength(1)
    expect(SHEET.declaredFor('tm-disk-author', 'tm-disk-name').fill?.reads).toStrictEqual(partner)
    expect(statesFor('fill', 'tm-disk-name')).toStrictEqual(['hover', 'focus-visible'])
  })

  it('take the pointer across each name’s whole band, between and around its letters', () => {
    expect(SHEET.declaredFor('tm-disk-reach')['pointer-events']?.values).toStrictEqual(['all'])
  })

  it('draw each name’s rule under the pointer or the keyboard', () => {
    expect(statesFor('stroke-dashoffset', 'tm-disk-rule')).toStrictEqual(['hover', 'focus-visible'])
  })

  it('hold a focused name’s rule heavier than the pointer draws it', () => {
    const [pointed, focused] = SHEET.rules
      .filter(rule => rule.names('tm-disk-rule'))
      .flatMap(rule => rule.declared.filter(one => one.name === 'stroke-width'))
      .map(one => Number(one.values[0]!.replace(/px$/u, '')))
    expect(focused).toBeGreaterThan(pointed!)
    expect(statesFor('stroke-width', 'tm-disk-rule')).toStrictEqual(['focus-visible'])
  })
})
