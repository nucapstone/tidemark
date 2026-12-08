import { describe, expect, it } from 'vitest'

import { blended, contrast, faded, lightness, unscaled } from '../../../../docs/.vitepress/lib/shared/identity/color.ts'
import * as palette                                      from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'

describe('contrast', () => {
  it.each([
    { color: '#000000', ground: '#ffffff', mark: true,  ratio: 21,   text: true  },
    { color: '#5069ad', ground: '#5069ad', mark: false, ratio: 1,    text: false },
    { color: '#949494', ground: '#ffffff', mark: true,  ratio: 3.03, text: false }
  ])('measures $color on $ground at $ratio:1, reaching a mark $mark and text $text', ({
    color,
    ground,
    mark,
    ratio,
    text
  }) => {
    const reading = contrast(color, ground)
    expect([reading.mark, reading.text]).toStrictEqual([mark, text])
    expect(reading.ratio).toBeCloseTo(ratio, 2)
  })

  it('reads the same either way round, as WCAG measures it', () => {
    expect(contrast('#1a1a1a', '#f2f1ee')).toStrictEqual(contrast('#f2f1ee', '#1a1a1a'))
  })
})

describe('lightness', () => {
  it.each([
    { color: '#000000', lightness: 0 },
    { color: '#ffffff', lightness: 1 }
  ])('reads $color at $lightness', ({ color, lightness: expected }) => {
    expect(lightness(color)).toBeCloseTo(expected, 6)
  })

  it('reads each of a ladder’s ramp steps lighter than the one before it', () => {
    const read = palette.LADDERS.toronto.map(token => lightness(palette.PALETTE[token]))
    expect(read.toSorted((a, b) => a - b)).toStrictEqual(read)
  })
})

describe('a mix written as a hex', () => {
  it.each([
    { color: '#000000', into: '#ffffff', mixed: '#000000', share: 100 },
    { color: '#000000', into: '#ffffff', mixed: '#ffffff', share: 0   },
    { color: '#000000', into: '#ffffff', mixed: '#636363', share: 50  }
  ])('mixes $share percent of $color into $into in oklab as $mixed', ({ color, into, mixed, share }) => {
    expect(blended(color, into, share)).toBe(mixed)
  })

  it('fades a color by writing its alpha into the hex', () => {
    expect(faded(palette.PALETTE.toronto, 0.6)).toBe(`${palette.PALETTE.toronto}99`)
  })
})

describe('unscaled', () => {
  // Haze mixes as Mid does and keeps half its chroma, so its whole mix is Mid itself.
  it('passes a ramp step that keeps half its chroma through the whole mix it scales', () => {
    const { color, step } = palette.RAMP_STEPS['toronto-haze']
    expect(unscaled(palette.PALETTE[color], step)).toBe(palette.PALETTE['toronto-mid'])
  })
})
