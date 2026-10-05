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

describe('the opened page’s words', () => {
  it.each([
    {
      does     : 'sets the first lines’ face and line height on their box, so its query counts their lines',
      names    : ['tm-opened-lines'],
      property : 'font',
      reads    : { numbers: [400, 1.6], reads: ['--vp-font-family-base'], values: ['14.5px'] }
    },
    {
      does     : 'sets each paragraph of the first lines in the line height of their box',
      names    : ['tm-opened-text', 'p'],
      property : 'line-height',
      reads    : { values: ['inherit'] }
    },
    {
      does     : 'fades the last two of the first lines from solid to clear where their box ends',
      names    : ['tm-opened-text'],
      property : 'mask-image',
      reads    : { colors: ['#000000ff', '#00000000'], values: ['-2lh'] }
    },
    {
      does     : 'sets each other page’s minutes in figures of one width',
      names    : ['tm-opened-minutes'],
      property : 'font-variant-numeric',
      reads    : { values: ['tabular-nums'] }
    }
  ])('$does', ({ names, property, reads }) => {
    expect(SHEET.declaredFor(...names)[property]).toMatchObject(reads)
  })
})

describe('the container rules a sheet reads', () => {
  it('reads each size a container query asks about, however its conditions join', () => {
    expect(Sheet.read('@container (height < 3lh) and (not (width > 2px)) { a { b: c } }').containers
      .map(rule => rule.sizes)).toStrictEqual([['height < 3lh', 'not width > 2px']])
  })
})
