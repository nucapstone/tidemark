import { readFileSync } from 'node:fs'

import { expect, it } from 'vitest'

const SITE = readFileSync(new URL('../../../theme/tailwind/site.css', import.meta.url), 'utf8')

it('orders the layers so every utility outranks every sheet the site layers as legacy', () => {
  expect(SITE).toMatch(/^@layer theme, base, legacy, components, utilities;$/mu)
})

it('leaves the page’s base styles to VitePress, taking no preflight of Tailwind’s own', () => {
  const imported = [...SITE.matchAll(/^@import '([^']+)'/gmu)].map(([, sheet]) => sheet!)
  expect(imported.filter(sheet => sheet.startsWith('tailwindcss')))
    .toStrictEqual(['tailwindcss/theme.css', 'tailwindcss/utilities.css'])
})
