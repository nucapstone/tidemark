import { describe, expect, it } from 'vitest'

import { Sheet }   from '../../../common/sheet/sheet.ts'
import { WRITTEN } from '../../../common/sheet/written.ts'

/**
 * The reading order's own sheet, as the build reads it.
 */
const SHEET = Sheet.read(WRITTEN.find(sheet => sheet.name === 'front/reading-order.css')!.css)

/**
 * What each container rule asking about `size` sets, every declaration written
 * as the class it lands on beside its property and its value.
 */
const setUnder = (size: string): string[][] => SHEET.containers.filter(rule => rule.sizes.includes(size))
  .map(({ rules }) => rules.flatMap(rule => rule.declared
    .map(one => `${rule.classes.at(-1)}: ${one.name} ${one.values.join(' ')}`)))

describe('the plate’s containers', () => {
  it.each(['tm-reading-plate', 'tm-opened-lines'])('sizes %s as a container both ways', name => {
    expect(SHEET.declaredFor(name)['container-type']?.values).toStrictEqual(['size'])
  })

  it('sets the first lines’ face on their box, so the lines its query counts are the lines it holds', () => {
    const { font } = SHEET.declaredFor('tm-opened-lines')
    expect([font?.values, font?.reads]).toStrictEqual([['14.5px'], ['--vp-font-family-base']])
    expect(SHEET.declaredFor('tm-opened-text', 'p')['line-height']?.values).toStrictEqual(['inherit'])
  })

  it('fades the last two of the first lines out where their box ends', () => {
    expect(SHEET.declaredFor('tm-opened-text')['mask-image']?.values).toStrictEqual(['-2lh'])
  })

  it.each([
    {
      does : 'leaves the first lines out wherever their box holds fewer than three',
      sets : ['tm-opened-text: display none'],
      size : 'height < 3lh'
    },
    {
      does : 'sets a short plate’s opened page a step tighter and its locator a step lower',
      size : 'height < 880px',
      sets : [
        'tm-opened-title: margin 4px 0px 6px 0px', 'tm-opened-title: font-size 20px',
        'tm-opened-page: padding 3px 0px 3px 0px', 'tm-opened-lines: margin-bottom 6px',
        'tm-locator: height 72px'
      ]
    }
  ])('$does', ({ sets, size }) => {
    expect(setUnder(size)).toStrictEqual([sets])
  })

  it('carries no container rule but the two the plate asks about', () => {
    expect(SHEET.containers.map(rule => rule.sizes)).toStrictEqual([['height < 3lh'], ['height < 880px']])
  })
})

describe('the container rules a sheet reads', () => {
  it('reads each size a container query asks about, however its conditions join', () => {
    expect(Sheet.read('@container (height < 3lh) and (not (width > 2px)) { a { b: c } }').containers
      .map(rule => rule.sizes)).toStrictEqual([['height < 3lh', 'not width > 2px']])
  })
})
