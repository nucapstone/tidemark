import { readFileSync } from 'node:fs'

import { displayable, formatHex, wcagContrast } from 'culori'
import { describe, expect, it }                 from 'vitest'

import { mixed }                   from '../../lib/shared/identity/color.ts'
import * as palette                from '../../lib/shared/palette.ts'
import { setup }                   from '../common/front.ts'
import { attributeOf, elementsIn } from '../common/markup.ts'
import { leastOnSheer }            from '../common/sheer.ts'

const RAMP_STEPS = Object.entries(palette.RAMP_STEPS)
  .map(([token, { color, step }]) => ({ color, step, token }))
const ROLES   = Object.keys(palette.ROLES) as palette.RoleName[]
const SERVED  = readFileSync(new URL('../../lib/rendered/values.css', import.meta.url), 'utf8')
const GROUNDS = ROLES.filter(role => palette.ROLES[role].kind === 'ground')
const TEXTS   = ROLES.filter(role => palette.ROLES[role].kind === 'text')
// A link on the sheer surface takes the deeper link, so the surface holds every other word role.
const SHEER_TEXTS = TEXTS.filter(role => role !== 'link')

/**
 * Each color the setup block's highlighting gives its words under `scheme`,
 * read off the style every token of the block carries.
 */
const highlighted = (scheme: palette.Scheme): string[] => [...new Set(elementsIn(setup).flatMap(({ node }) =>
  (attributeOf(node, 'style') ?? '').split(';').flatMap(setting => {
    const [name, value] = setting.split(':')
    return name === `--shiki-${scheme}` && value ? [value] : []
  })))]

describe('the ramps', () => {
  // A mix outside sRGB would be mapped back by the browser and clipped by the hex, so the two could part.
  it.each(RAMP_STEPS)(
    'holds $token to $step.share% of $step.toward mixed into $color '
      + 'at $step.chroma of its chroma, inside sRGB',
    ({ color, step }) => {
      const mix = mixed(palette.PALETTE[color], step)
      expect(displayable(mix)).toBe(true)
      expect(formatHex(mix)).toBe(step.hex)
    }
  )

  // Every role a page sets words in, on every ground a page sets words on, under both schemes.
  it.each(palette.SCHEMES.flatMap(scheme =>
    GROUNDS.flatMap(ground => TEXTS.map(text => ({ ground, scheme, text })))))(
    'sets $text on $ground under the $scheme scheme at the AA ratio',
    ({ ground, scheme, text }) => {
      expect(wcagContrast(palette.shadeOf(text, scheme), palette.shadeOf(ground, scheme)))
        .toBeGreaterThanOrEqual(palette.CONTRASTS.text)
    }
  )

  it('keeps Toronto itself off dark-scheme body text, where it falls short of AA', () => {
    expect(wcagContrast(palette.PALETTE.toronto, palette.PALETTE.dark)).toBeLessThan(palette.CONTRASTS.text)
  })
})

describe('the sheer surface over the water', () => {
  // Every word role holds its ratio over whichever of the water's lines runs beneath the surface.
  it.each(palette.SCHEMES.flatMap(scheme => SHEER_TEXTS.map(text => ({ scheme, text }))))(
    'holds $text at the AA ratio on the sheer surface under the $scheme scheme',
    ({ scheme, text }) => {
      expect(leastOnSheer(palette.shadeOf(text, scheme), scheme))
        .toBeGreaterThanOrEqual(palette.CONTRASTS.text)
    }
  )

  // The setup block's words keep the colors its highlighting gives them, on a plate standing on the surface.
  it.each(palette.SCHEMES.flatMap(scheme => highlighted(scheme).map(color => ({ color, scheme }))))(
    'holds the setup block’s $color at the AA ratio on the sheer surface under the $scheme scheme',
    ({ color, scheme }) => {
      expect(leastOnSheer(color, scheme)).toBeGreaterThanOrEqual(palette.CONTRASTS.text)
    }
  )

  it('finds a highlighted color in the setup block under both schemes', () => {
    expect(palette.SCHEMES.map(scheme => highlighted(scheme).length)).not.toContain(0)
  })

  it('declares the sheer surface in the sheet the site serves, laying the raised role', () => {
    const { dark, light } = palette.TRANSLUCENT.sheer
    expect(SERVED).toContain('--tm-sheer: ')
    for (const share of [light, dark]) expect(SERVED).toContain(`var(--tm-raised) ${share}%`)
  })
})

describe('the custom property a declared value takes', () => {
  it.each([
    { name: 'stroke-1.3', read: String.raw`var(--tm-stroke-1\.3)` },
    { name: 'toronto',    read: 'var(--tm-toronto)'               }
  ])('reads $name as $read, a point in its name escaped', ({ name, read }) => {
    expect(palette.declared(name)).toBe(read)
  })

  it.each(palette.SCHEMES.flatMap(scheme => ROLES.map(role => ({ role, scheme }))))(
    'reads $role under the $scheme scheme as the property of the palette color it takes there',
    ({ role, scheme }) => {
      const named = palette.swatchUnder(role, scheme).slice('var(--tm-'.length, -1) as palette.PaletteName
      expect(palette.PALETTE[named]).toBe(palette.shadeOf(role, scheme))
    }
  )

  it('reads a palette color under either scheme as its own property', () => {
    expect(palette.SCHEMES.map(scheme => palette.swatchUnder('toronto', scheme)))
      .toStrictEqual(palette.SCHEMES.map(() => 'var(--tm-toronto)'))
  })
})
