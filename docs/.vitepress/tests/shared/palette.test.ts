import { formatHex, interpolate, oklch, wcagContrast } from 'culori'
import { describe, expect, it }                        from 'vitest'

import * as palette from '../../lib/shared/palette.ts'

const BODY_TEXT = 4.5
const GROUNDS   = ['elevated', 'page', 'raised', 'sunken'] as const satisfies palette.RoleName[]
const SCHEMES   = ['dark', 'light'] as const
const STEPS     = Object.entries(palette.RAMPS).flatMap(([color, ramp]) =>
  Object.entries(ramp).map(([step, { chroma, hex, share, toward }]) =>
    ({ chroma, color: color as palette.PaletteName, hex, share, step, toward })))

const TEXTS = (Object.keys(palette.ROLES) as palette.RoleName[])
  .filter(role => ['deep', 'ink', 'link', 'quiet'].includes(role) || role.endsWith('-text'))

// The blend a browser computes for `color-mix(in oklch, <color>, <toward> <share>%)`, whose chroma
// a relative color then scales by `chroma`.
const mixed = (color: string, share: number, toward: string, chroma: number): string => {
  const mix = oklch(interpolate([color, toward], 'oklch')(share / 100))
  return formatHex({ ...mix, c: mix.c * chroma })
}

describe('the ramps', () => {
  it.each(STEPS)(
    'holds $color-$step to $share% of $toward mixed into $color at $chroma of its chroma',
    ({ chroma, color, hex, share, toward }) => {
      expect(hex).toBe(mixed(palette.PALETTE[color], share, toward, chroma))
    }
  )

  // Every role a page sets words in, on every ground a page sets words on, under both schemes.
  it.each(SCHEMES.flatMap(scheme => GROUNDS.flatMap(ground => TEXTS.map(text => ({ ground, scheme, text })))))(
    'sets $text on $ground under the $scheme scheme at the AA ratio',
    ({ ground, scheme, text }) => {
      const shade = (role: palette.RoleName) => palette.PALETTE[palette.ROLES[role][scheme]]
      expect(wcagContrast(shade(text), shade(ground))).toBeGreaterThanOrEqual(BODY_TEXT)
    }
  )

  it('keeps Toronto itself off dark-scheme body text, where it falls short of AA', () => {
    expect(wcagContrast(palette.PALETTE.toronto, palette.PALETTE.dark)).toBeLessThan(BODY_TEXT)
  })
})

describe('paletteCss', () => {
  it('declares each color on the root, then each role, switching only where the schemes differ', () => {
    const roles = { ink: { dark: 'dark', light: 'toronto' }, page: { dark: 'dark', light: 'dark' } } as const
    expect(palette.paletteCss({ dark: '#1a1a1a', toronto: '#5069ad' }, roles, { color: 'dark', dark: 30, light: 40 }))
      .toBe(
        ':root {\n'
        + '  --tm-dark: #1a1a1a;\n'
        + '  --tm-toronto: #5069ad;\n'
        + '  --tm-ink: light-dark(var(--tm-toronto), var(--tm-dark));\n'
        + '  --tm-page: var(--tm-dark);\n'
        + '  --tm-rule: light-dark(color-mix(in srgb, var(--tm-dark) 40%, transparent), '
        + 'color-mix(in srgb, var(--tm-dark) 30%, transparent));\n'
        + '}\n'
      )
  })
})
