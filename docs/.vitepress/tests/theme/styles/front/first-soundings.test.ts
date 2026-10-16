import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * First Soundings' own sheet, as the build reads it.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'front/first-soundings.css')!.css)
/**
 * How tall the window stands, in rem, which at the default font size has to
 * stay under the 362 pixels the staff beside it keeps its rows to the lines
 * they hold within, past which the rows grow a whole line each and the widget
 * jumps by about seventy pixels.
 */
const HEIGHT = 22.5

/**
 * What the rules inside the media rule asking about `width` set, every
 * declaration written as the class it lands on beside its property and value.
 */
const setUnder = (width: string): string[] => SHEET.media.filter(rule => rule.widths.includes(width))
  .flatMap(({ rules }) => rules.flatMap(rule => rule.declared
    .map(one => `${rule.classes.at(-1)}: ${one.name} ${one.values.join(' ')}`)))

describe('the window beside the staff', () => {
  it('stands at one height every section’s feature fits inside, short of where the staff’s rows grow', () => {
    expect(SHEET.declaredFor('tm-soundings-window').height?.values).toStrictEqual([`${HEIGHT}rem`])
    expect(HEIGHT * 16).toBeLessThan(362)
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
