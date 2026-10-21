import { readFileSync } from 'node:fs'

import { expect, it } from 'vitest'

import lint from '../../../.oxlintrc.json' with { type: 'json' }

const SHEET = new URL('../../../theme/tailwind/site.css', import.meta.url)
const SITE  = readFileSync(SHEET, 'utf8')

it('orders the layers so every utility outranks every sheet the site layers as legacy', () => {
  expect(SITE).toMatch(/^@layer theme, base, legacy, components, utilities;$/mu)
})

it('declares every value beneath the legacy sheets, so a rule among them that resets one still holds', () => {
  expect(SITE).toContain("@import '../../lib/rendered/values.css' layer(theme);")
})

it('leaves the page’s base styles to VitePress, taking no preflight of Tailwind’s own', () => {
  const imported = [...SITE.matchAll(/^@import '([^']+)'/gmu)].map(([, sheet]) => sheet!)
  expect(imported.filter(sheet => sheet.startsWith('tailwindcss')))
    .toStrictEqual(['tailwindcss/theme.css', 'tailwindcss/utilities.css'])
})

it('holds every module Tailwind reads, and no other, to the classes Tailwind knows', () => {
  const read   = [...SITE.matchAll(/^@source '([^']+)'/gmu)].map(([, module]) => new URL(module!, SHEET).href)
  const linted = lint.overrides
    .filter(({ rules }) => rules['better-tailwindcss/no-unknown-classes'][0] === 'error')
    .flatMap(override => override.files)
    .map(module => new URL(module, new URL('../../../', import.meta.url)).href)
  expect(linted).toStrictEqual(read)
})
