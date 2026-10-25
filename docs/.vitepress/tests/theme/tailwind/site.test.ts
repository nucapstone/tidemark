import { globSync, readFileSync } from 'node:fs'
import { matchesGlob, relative }  from 'node:path'
import { fileURLToPath }          from 'node:url'

import { compile, optimize } from '@tailwindcss/node'
import { expect, it }        from 'vitest'

import lint from '../../../config/.oxlintrc.json' with { type: 'json' }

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
  const folder  = fileURLToPath(new URL('../../../', import.meta.url))
  const modules = globSync('**/*.{ts,vue}', { cwd: folder })
  const read    = [...SITE.matchAll(/^@source '([^']+)'/gmu)]
    .map(([, module]) => relative(folder, fileURLToPath(new URL(module!, SHEET))))
  const linted  = lint.overrides
    .filter(({ rules }) => rules['better-tailwindcss/no-unknown-classes'][0] === 'error')
    .flatMap(override => override.files)
  expect(linted.map(pattern => modules.filter(module => matchesGlob(module, pattern))))
    .toStrictEqual(read.map(module => [module]))
})

it('builds the bat’s October rule, so the bat shows while the page’s root carries the season', async () => {
  const built = await compile(SITE, { base: fileURLToPath(new URL('.', SHEET)), onDependency: () => {} })
  expect(optimize(built.build(['october:block'])).code)
    .toMatch(/\.october\\:block:where\(\[data-october\], \[data-october\] \*\) \{\s*display: block;/u)
})
