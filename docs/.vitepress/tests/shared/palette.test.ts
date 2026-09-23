import { formatHex, interpolate, wcagContrast } from 'culori'
import { describe, expect, it }                 from 'vitest'

import * as palette from '../../lib/shared/palette.ts'

const BODY_TEXT = 4.5
const STEPS     = Object.entries(palette.RAMPS).flatMap(([color, ramp]) =>
  Object.entries(ramp).map(([step, { hex, share, toward }]) =>
    ({ color: color as palette.PaletteName, hex, share, step, toward })))

// The blend a browser computes for `color-mix(in oklch, <color>, <toward> <share>%)`.
const mixed = (color: string, share: number, toward: string): string =>
  formatHex(interpolate([color, toward], 'oklch')(share / 100))

describe('the ramps', () => {
  it.each(STEPS)(
    'holds $color-$step to $share% of $toward mixed into $color',
    ({ color, hex, share, toward }) => {
      expect(hex).toBe(mixed(palette.PALETTE[color], share, toward))
    }
  )

  // Every ground a page sets text on, paired with the link and the hover that scheme reads.
  it.each([
    { ground: 'ground',      text: 'toronto'      },
    { ground: 'ground',      text: 'toronto-deep' },
    { ground: 'ground-lift', text: 'toronto'      },
    { ground: 'ground-lift', text: 'toronto-deep' },
    { ground: 'dark',        text: 'toronto-mid'  },
    { ground: 'dark',        text: 'toronto-pale' },
    { ground: 'dark-lift',   text: 'toronto-mid'  },
    { ground: 'dark-lift',   text: 'toronto-pale' },
    { ground: 'dark-sink',   text: 'toronto-mid'  },
    { ground: 'dark-sink',   text: 'toronto-pale' }
  ] satisfies { ground: palette.PaletteName, text: palette.PaletteName }[])(
    'sets $text as body text on $ground at the AA ratio',
    ({ ground, text }) => {
      expect(wcagContrast(palette.PALETTE[text], palette.PALETTE[ground])).toBeGreaterThanOrEqual(BODY_TEXT)
    }
  )

  it('keeps Toronto itself off dark-scheme body text, where it falls short of AA', () => {
    expect(wcagContrast(palette.PALETTE.toronto, palette.PALETTE.dark)).toBeLessThan(BODY_TEXT)
  })
})

describe('paletteCss', () => {
  it('declares one custom property per color on the root', () => {
    expect(palette.paletteCss({ dark: '#1a1a1a', toronto: '#5069ad' }))
      .toBe(':root {\n  --tm-dark: #1a1a1a;\n  --tm-toronto: #5069ad;\n}\n')
  })
})
