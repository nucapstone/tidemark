import { globSync, readFileSync } from 'node:fs'
import { matchesGlob, relative }  from 'node:path'
import { fileURLToPath }          from 'node:url'

import { compile, optimize } from '@tailwindcss/node'
import { expect, it }        from 'vitest'

import lint from '../../../config/.oxlintrc.json' with { type: 'json' }

const DOCS   = fileURLToPath(new URL('../../../../', import.meta.url))
const KIT    = new URL('../../../../kit/styles/kit.css', import.meta.url)
const SHEET  = new URL('../../../theme/tailwind/site.css', import.meta.url)
const THEMED = fileURLToPath(new URL('../../../', import.meta.url))
/**
 * Every module of the site's, as a path from `docs/.vitepress/`, and every
 * module of the kit's, as a path from `docs/`, so no path opens on a folder
 * whose name a glob's `**` passes over for its leading dot.
 */
const MODULES = [
  ...globSync('**/*.{ts,vue}', { cwd: THEMED }),
  ...globSync('kit/**/*.{ts,tsx}', { cwd: DOCS, exclude: ['**/node_modules/**'] })
]
const SITE = readFileSync(SHEET, 'utf8')

/**
 * Every module one of `patterns` matches, in sorted order.
 */
const matched = (patterns: readonly string[]): string[] =>
  MODULES.filter(module => patterns.some(pattern => matchesGlob(module, pattern))).toSorted()

/**
 * Every source `sheet` names through an `@source` line, as a path from
 * `root`.
 */
const sourcedBy = (sheet: URL, root: string): string[] =>
  [...readFileSync(sheet, 'utf8').matchAll(/^@source '([^']+)'/gmu)]
    .map(([, source]) => relative(root, fileURLToPath(new URL(source!, sheet))))

it('orders the layers so every utility outranks every sheet the site layers as legacy', () => {
  expect(SITE).toMatch(/^@layer theme, base, legacy, components, utilities;$/mu)
})

it('declares every value through the kit beneath the legacy sheets, so a rule among them that resets one still holds', () => {
  expect(readFileSync(KIT, 'utf8')).toContain("@import './values.css' layer(theme);")
  expect(SITE).not.toMatch(/^@import '\.[^']*(?:values|theme)\.css'/mu)
})

it('leaves the page’s base styles to VitePress, taking no preflight of Tailwind’s own', () => {
  const imported = [...SITE.matchAll(/^@import '([^']+)'/gmu)].map(([, sheet]) => sheet!)
  expect(imported.filter(sheet => sheet.startsWith('tailwindcss')))
    .toStrictEqual(['tailwindcss/theme.css', 'tailwindcss/utilities.css'])
})

it('holds every module Tailwind reads, the site’s and the kit’s, and no other, to the classes Tailwind knows', () => {
  const linted = lint.overrides
    .filter(({ rules }) => rules['better-tailwindcss/no-unknown-classes']?.[0] === 'error')
    .flatMap(override => override.files)
  expect(matched(linted)).toStrictEqual(matched([...sourcedBy(SHEET, THEMED), ...sourcedBy(KIT, DOCS)]))
})

it('builds the bat’s October rule, so the bat shows while the page’s root carries the season', async () => {
  const built = await compile(SITE, { base: fileURLToPath(new URL('.', SHEET)), onDependency: () => {} })
  expect(optimize(built.build(['october:block'])).code)
    .toMatch(/\.october\\:block:where\(\[data-october\], \[data-october\] \*\) \{\s*display: block;/u)
})
