import { describe, expect, it } from 'vitest'

import type { Declared } from '../../../common/sheet/declared.ts'
import { sheetAt }       from '../../../common/sheet/written.ts'

/**
 * First Soundings' own sheet, as the build reads it.
 */
const SHEET = sheetAt('front/first-soundings.css')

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
    ].map(declared => declared?.grow)).toStrictEqual([undefined, 1, 1])
  })

  it('keeps each line of its page card one line tall whatever it says, cut short rather than wrapped', () => {
    const line = SHEET.declaredFor('tm-soundings-holding')
    expect([line['min-height']?.values, line['line-height']?.values, line['white-space']?.values])
      .toStrictEqual([['1lh'], ['20px'], ['nowrap']])
  })

  it('keeps its page card’s title in First Soundings’ ink under the pointer, over the theme’s link', () => {
    expect(SHEET.rules.filter(rule => rule.statesSetting('color', 'tm-soundings-page').length > 0)
      .map(rule => [rule.statesSetting('color', 'tm-soundings-page'), rule.declared.find(one => one.name === 'color')?.reads]))
      .toStrictEqual([[['hover'], ['--tm-soundings-ink']]])
  })

  it('stands its page card 64 px tall, the title’s link covering the card and the ring inside its edge', () => {
    const card = SHEET.declaredFor('tm-soundings-card')
    const page = SHEET.declaredFor('tm-soundings-page')
    expect([card.position?.keyword, page.position?.keyword, page.inset?.values, card['outline-offset']?.values])
      .toStrictEqual(['relative', 'absolute', ['0px', '0px', '0px', '0px'], ['-4px']])
    expect([card['border-top']?.values, card.padding?.values, card.gap?.values, page.font?.values])
      .toStrictEqual([['1px', 'solid'], ['7px', '12px', '8px', '12px'], ['4px', '16px'], ['17px', '24px']])
  })

  it('keeps each row’s link close over the next row, so four rows stand as tall as the window', () => {
    expect(SHEET.declaredFor('tm-soundings-row').padding)
      .toMatchObject({ reads: ['--tm-soundings-clear'], values: ['12px', '10px', '76px'] })
  })

  it('hides a section’s feature once it has faded, so nothing in it stands over the one shown', () => {
    expect(SHEET.declaredFor('tm-soundings-layers', 'tm-stack-layer').visibility?.values).toStrictEqual(['hidden'])
  })

  it('sets the window aside under a 48rem viewport alone', () => {
    expect(setUnder('48rem')).toStrictEqual(['tm-soundings-panel: display none'])
  })

  it('stands the window under the staff wherever the widget stands narrower than 52rem, on the glass as on the front page', () => {
    expect([SHEET.declaredFor('tm-soundings')['container-type']?.values, SHEET.containers
      .filter(rule => rule.sizes.includes('width < 52rem'))
      .flatMap(({ rules }) => rules.flatMap(rule => rule.declared.map(one => `${rule.classes.at(-1)}: ${one.name}`)))])
      .toStrictEqual([['inline-size'], ['tm-soundings: grid-column']])
  })
})
