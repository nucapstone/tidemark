import { formatHex, interpolate, oklch, wcagContrast } from 'culori'
import { describe, expect, it }                        from 'vitest'

import * as palette                from '../../lib/shared/palette.ts'
import { setup }                   from '../common/front.ts'
import { attributeOf, elementsIn } from '../common/markup.ts'
import * as shades                 from '../common/shades.ts'
import { leastOnSheer }            from '../common/sheer.ts'

const BODY_TEXT = 4.5
const GROUNDS   = ['elevated', 'page', 'raised', 'sunken'] as const satisfies palette.RoleName[]
const STEPS     = Object.entries(palette.RAMPS).flatMap(([color, ramp]) =>
  Object.entries(ramp).map(([step, { chroma, hex, share, toward }]) =>
    ({ chroma, color: color as palette.PaletteName, hex, share, step, toward })))

const TEXTS = (Object.keys(palette.ROLES) as palette.RoleName[])
  .filter(role => ['deep', 'ink', 'link', 'quiet'].includes(role) || role.endsWith('-text'))
// A link on the sheer surface takes the deeper link, so the surface holds every other word role.
const SHEER_TEXTS = TEXTS.filter(role => role !== 'link')

/**
 * Each color the setup block's highlighting gives its words under `scheme`,
 * read off the style every token of the block carries.
 */
const highlighted = (scheme: shades.Scheme): string[] => [...new Set(elementsIn(setup).flatMap(({ node }) =>
  (attributeOf(node, 'style') ?? '').split(';').flatMap(setting => {
    const [name, value] = setting.split(':')
    return name === `--shiki-${scheme}` && value ? [value] : []
  })))]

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
  it.each(shades.SCHEMES.flatMap(scheme =>
    GROUNDS.flatMap(ground => TEXTS.map(text => ({ ground, scheme, text })))))(
    'sets $text on $ground under the $scheme scheme at the AA ratio',
    ({ ground, scheme, text }) => {
      expect(wcagContrast(shades.shadeOf(text, scheme), shades.shadeOf(ground, scheme)))
        .toBeGreaterThanOrEqual(BODY_TEXT)
    }
  )

  it('keeps Toronto itself off dark-scheme body text, where it falls short of AA', () => {
    expect(wcagContrast(palette.PALETTE.toronto, palette.PALETTE.dark)).toBeLessThan(BODY_TEXT)
  })
})

describe('the sheer surface over the water', () => {
  // Every word role holds its ratio over whichever of the water's lines runs beneath the surface.
  it.each(shades.SCHEMES.flatMap(scheme => SHEER_TEXTS.map(text => ({ scheme, text }))))(
    'holds $text at the AA ratio on the sheer surface under the $scheme scheme',
    ({ scheme, text }) => {
      expect(leastOnSheer(shades.shadeOf(text, scheme), scheme)).toBeGreaterThanOrEqual(BODY_TEXT)
    }
  )

  // The setup block's words keep the colors its highlighting gives them, on a plate that lays the surface.
  it.each(shades.SCHEMES.flatMap(scheme => highlighted(scheme).map(color => ({ color, scheme }))))(
    'holds the setup block’s $color at the AA ratio on the sheer surface under the $scheme scheme',
    ({ color, scheme }) => {
      expect(leastOnSheer(color, scheme)).toBeGreaterThanOrEqual(BODY_TEXT)
    }
  )

  it('finds a highlighted color in the setup block under both schemes', () => {
    expect(shades.SCHEMES.map(scheme => highlighted(scheme).length)).not.toContain(0)
  })

  it('declares the sheer surface in the sheet the site serves, laying the raised role', () => {
    const { dark, light } = palette.TRANSLUCENT.sheer
    const served          = palette.paletteCss()
    expect(served).toContain('--tm-sheer: ')
    for (const share of [light, dark]) expect(served).toContain(`var(--tm-raised) ${share}%`)
  })
})

describe('paletteCss', () => {
  it('writes each color, then each role, then each translucent one, switching where schemes differ', () => {
    const roles = { ink: { dark: 'dark', light: 'toronto' }, page: { dark: 'dark', light: 'dark' } } as const
    const translucent = {
      rule  : { color: 'dark', dark: 30, light: 40 },
      sheer : { color: 'ink', dark: 75, light: 75 }
    } as const
    expect(palette.paletteCss({ dark: '#1a1a1a', toronto: '#5069ad' }, roles, translucent))
      .toBe(
        ':root {\n'
        + '  --tm-dark: #1a1a1a;\n'
        + '  --tm-toronto: #5069ad;\n'
        + '  --tm-ink: light-dark(var(--tm-toronto), var(--tm-dark));\n'
        + '  --tm-page: var(--tm-dark);\n'
        + '  --tm-rule: light-dark(color-mix(in srgb, var(--tm-dark) 40%, transparent), '
        + 'color-mix(in srgb, var(--tm-dark) 30%, transparent));\n'
        + '  --tm-sheer: color-mix(in srgb, var(--tm-ink) 75%, transparent);\n'
        + '}\n'
      )
  })
})
