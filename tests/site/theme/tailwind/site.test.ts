import { globSync, readFileSync } from 'node:fs'
import { matchesGlob, relative }  from 'node:path'
import { fileURLToPath }          from 'node:url'

import { compile, optimize }    from '@tailwindcss/node'
import { Window }               from 'happy-dom'
import { describe, expect, it } from 'vitest'

import lint       from '../../../../docs/.vitepress/config/.oxlintrc.json' with { type: 'json' }
import { SPLASH } from '../../../../docs/.vitepress/lib/shared/site/constants.ts'

const DOCS   = fileURLToPath(new URL('../../../../docs/', import.meta.url))
const KIT    = new URL('../../../../docs/kit/styles/kit.css', import.meta.url)
const PROSE  = new URL('../../../../docs/.vitepress/theme/styles/doc/prose.css', import.meta.url)
const SHEET  = new URL('../../../../docs/.vitepress/theme/tailwind/site.css', import.meta.url)
const THEMED = fileURLToPath(new URL('../../../../docs/.vitepress/', import.meta.url))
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
 * The Tailwind build of `sheet`, resolving what it imports from its own folder.
 */
const compiled = (sheet: URL): ReturnType<typeof compile> =>
  compile(readFileSync(sheet, 'utf8'), { base: fileURLToPath(new URL('.', sheet)), onDependency: () => {} })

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

it.each([
  `.${SPLASH} main > .vp-doc > div > :not([data-visual], [data-visual] ~ *)`,
  `.${SPLASH} main > .vp-doc > div > [data-visual]:not([data-visual] ~ *)`,
  `.Layout.${SPLASH} .VPContent.has-sidebar`,
  `.Layout.${SPLASH} .VPSidebar:not(.open)`,
  `.Layout.${SPLASH} .VPNavBar.has-sidebar`
])('lays a splash out on the class the configuration sets on its page, in %s', async selector => {
  expect((await compiled(PROSE)).build([])).toContain(selector)
})

it('hides what precedes a splash page’s first drawing and nothing in the page a preview inside it '
 + 'shrinks', async () => {
  const { document, getComputedStyle } = new Window()
  document.head.innerHTML = `<style>${(await compiled(PROSE)).build([])}</style>`
  document.body.innerHTML = `<div class="${SPLASH}"><main><div class="vp-doc"><div>`
    + '<h1>Title</h1><p>Opening</p><div data-visual="walkthrough">'
    + '<span class="vp-doc"><div><p>Preview</p></div></span>'
    + '</div></div></div></main></div>'
  expect([...document.querySelectorAll('main > .vp-doc > div *')]
    .filter(one => getComputedStyle(one).display === 'none')
    .map(one => one.textContent)).toStrictEqual(['Title', 'Opening'])
})

describe('the small capitals', () => {
  const CAPS = /font-family: var\(--vp-font-family-mono\);\s*font-size: var\(--tm-text-11\\\.2\);\s*letter-spacing: var\(--tm-tracking-0\\\.1\);\s*text-transform: uppercase;/u

  it('sets a widget’s label on the declared values through the one utility', async () => {
    expect((await compiled(SHEET)).build(['caps'])).toMatch(CAPS)
  })

  it.each([
    ".vp-doc [class*='language-'] > span.lang",
    ".vp-doc [class*='language-'] > button.copy.copied::before",
    ".vp-doc [class*='language-'] > button.copy:hover.copied::before",
    '.vp-doc .footnotes::before'
  ])('sets the default theme’s %s through the same utility', async selector => {
    const sheet = (await compiled(PROSE)).build([])
    const rule  = sheet.slice(sheet.indexOf(selector))
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(CAPS)
  })
})

it('builds the bat’s October rule, so the bat shows while the page’s root carries the season', async () => {
  expect(optimize((await compiled(SHEET)).build(['october:block'])).code)
    .toMatch(/\.october\\:block:where\(\[data-october\], \[data-october\] \*\) \{\s*display: block;/u)
})

it('fades a pier reading from its own ebb time relative to its rise', async () => {
  const sheet = optimize((await compiled(SHEET)).build(['motion-safe:pier-reading'])).code
  expect(sheet).toContain('@keyframes pier-reading')
  expect(sheet).toMatch(/animation: pier-reading [^;]*var\(--tm-pier-rise\)/u)
  expect(sheet).toContain('--tm-pier-span: calc(var(--tm-pier-ebb) - var(--tm-pier-rise))')
  expect(sheet).toMatch(/--tm-pier-lit: [^;]*var\(--tm-pier-span\)/u)
  expect(sheet).toMatch(/opacity: [^;]*var\(--tm-pier-lit\)/u)
})

describe('the card a mark of the offsets page opens', () => {
  it('fades in whole over the calm pause under reduced motion, outranking the base sheet’s '
   + '1 ms', async () => {
    const sheet = optimize((await compiled(SHEET)).build(['swell-card'])).code
    expect(sheet).toMatch(/--animate-swell-fades: swell-fades var\(--tm-pause-calm\) /u)
    expect(sheet).toMatch(/\.swell-card:is\(\.tm-card-enter-from, \.tm-card-leave-to\) \{\s*translate: none/u)
    expect(sheet).toMatch(
      /@layer base \{\s*@media \(prefers-reduced-motion: reduce\) \{\s*\.swell-card \{\s*animation: var\(--animate-swell-fades\) !important;\s*\}\s*\.swell-card\.tm-card-leave-active \{\s*transition: opacity var\(--tm-pause-calm\) var\(--tm-ease-steady\) !important;/u
    )
  })

  it('opens its box over a move and its edge over a turn only where motion is allowed', async () => {
    const sheet = optimize((await compiled(SHEET)).build(['swell-card'])).code
    expect(sheet).toMatch(/--animate-swell: swell-opens var\(--tm-time-move\) [^,]+,\s*swell-tide var\(--tm-time-turn\) /u)
    expect(sheet).toMatch(/no-preference\)\s*\{\s*\.swell-card \{\s*animation: var\(--animate-swell\);/u)
  })

  it('rises each part a lag after the part below it only where motion is allowed', async () => {
    expect(optimize((await compiled(SHEET)).build(['swell-part'])).code).toMatch(
      /no-preference\)\s*\{\s*\.swell-part \{\s*animation: var\(--animate-swell-rises\);\s*animation-delay: calc\(var\(--tm-time-lag\) \* \(1 \+ 1\.5 \* var\(--tm-swell-step, 0\)\)\);/u
    )
  })
})
