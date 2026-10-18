import { describe, expect, it } from 'vitest'

import type { Declared } from '../../../common/sheet/declared.ts'
import { Sheet }         from '../../../common/sheet/sheet.ts'
import { WRITTEN }       from '../../../common/sheet/written.ts'

/**
 * First Soundings' own sheet, as the build reads it.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'front/first-soundings.css')!.css)

/**
 * How the rule naming exactly `classes` sets `property`.
 */
const setBy = (property: string, ...classes: string[]): Declared | undefined =>
  SHEET.rules.find(rule => rule.classes.join() === classes.join())?.declared
    .find(one => one.name === property)

/**
 * What the rules inside the media rule asking about `width` set, every
 * declaration written as the class it lands on beside its property and value.
 */
const setUnder = (width: string): string[] => SHEET.media.filter(rule => rule.widths.includes(width))
  .flatMap(({ rules }) => rules.flatMap(rule => rule.declared
    .map(one => `${rule.classes.at(-1)}: ${one.name} ${one.values.join(' ')}`)))

describe('the window beside the staff', () => {
  it('stands as tall as its tallest feature, its frame stretching to the staff beside it', () => {
    expect([
      setBy('height', 'tm-soundings-window'),
      setBy('flex', 'tm-soundings-window'),
      setBy('flex', 'tm-soundings-browser')
    ].map(declared => declared?.name)).toStrictEqual([undefined, 'flex', 'flex'])
  })

  it('keeps each line of its page card one line tall whatever it says, cut short rather than wrapped', () => {
    const line = SHEET.declaredFor('tm-soundings-holding')
    expect([line['min-height']?.values, line['line-height']?.values, line['white-space']?.values])
      .toStrictEqual([['1lh'], ['20px'], ['nowrap']])
  })

  it('keeps its page card’s title in First Soundings’ ink under the pointer, over the theme’s link', () => {
    expect(SHEET.rules.flatMap(rule => rule.statesSetting('color', 'tm-soundings-page')))
      .toStrictEqual(['hover'])
  })

  it('keeps each row’s link close over the next row, so four rows stand as tall as the window', () => {
    expect(SHEET.declaredFor('tm-soundings-row').padding)
      .toMatchObject({ reads: ['--tm-soundings-clear'], values: ['12px', '10px', '76px'] })
  })

  it('hides a section’s feature once it has faded, so nothing in it stands over the one shown', () => {
    expect(SHEET.declaredFor('tm-soundings-layers', 'tm-stack-layer').visibility?.values).toStrictEqual(['hidden'])
  })

  it.each([
    { set: ['tm-soundings: grid-template-columns 0px'], width: '60rem' },
    { set: ['tm-soundings-panel: display none'],        width: '48rem' }
  ])('sets under $width only $set', ({ set, width }) => {
    expect(setUnder(width)).toStrictEqual(set)
  })
})
