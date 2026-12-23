import fs from 'node:fs'
import path from 'node:path'

import { compile, optimize } from '@tailwindcss/node'
import type { HeadConfig, TransformContext } from 'vitepress'

import { LIFTED } from '../shared/sandbox/cabinet.ts'
import { sectionPage } from '../shared/site/routes.ts'
import { TALK_SHEET } from '../shared/talk/recording/tracks.ts'
import { KATEX } from './formulas.ts'
import { legacy } from './layer.ts'

const TALK_PAGE = sectionPage('background', 'talk')

/**
 * Links the compiled talk stylesheet from the head of the talk page so the
 * initial render paints with the talk layout already applied.
 */
export function talkHead({ pageData, siteData }: Pick<TransformContext, 'pageData' | 'siteData'>): HeadConfig[] {
  return pageData.relativePath === TALK_PAGE || pageData.params?.[LIFTED] === 'talk'
    ? [['link', { href: `${siteData.base}${TALK_SHEET}`, rel: 'stylesheet' }]]
    : []
}

/**
 * The embedded 2.0 talk sheet, relative to `docs/`.
 */
const ENTRY = 'classroom/presentations/styles/2.0/stage/embedded.css'
/**
 * The face of slide 5's handwriting, relative to `docs/`, which the talk sheet
 * alone declares.
 */
const HAND = 'node_modules/@fontsource/kalam/files/kalam-latin-400-normal.woff2'
/**
 * Orders Tailwind's sublayers inside `legacy`, so a utility outranks a base
 * rule.
 */
const LAYERS = '@layer theme, base, components, utilities;\n'
/**
 * The marks a slide draws a size up, relative to `docs/`, which outrank the
 * site's own only outside the `legacy` cascade layer.
 */
const MARKS = 'classroom/presentations/styles/stage/marks.css'
/**
 * The source folders whose class names the embedded 2.0 talk sheet builds
 * utilities for, relative to `docs/`.
 */
const SOURCES = [
  'classroom/presentations/{2.0,beats,corner,stage,transition}/**/*.ts',
  '.vitepress/theme/components/talk/{layers,stage}.ts'
]
/**
 * Any token in a slide or stage module that may name a Tailwind utility.
 */
const TOKEN = /[a-zA-Z0-9_:@./[\]-]+/gu

/**
 * Compiles the embedded 2.0 talk's stylesheet on its own through Tailwind,
 * referencing the site's theme without re-emitting it or pulling in the 1.0
 * talk's sheets, lays the compiled output in the `legacy` cascade layer, and
 * follows it with the slides' marks in the layer their own sheet names and the
 * `@font-face` of the handwriting, its file carried in the sheet.
 *
 * Args:
 *   docs: The absolute path of the repository's `docs/` folder.
 */
export async function compileTalkSheet(docs: string): Promise<string> {
  const entry = path.join(docs, ENTRY)
  const files = SOURCES.flatMap(pattern => fs.globSync(pattern, { cwd: docs }))
  const candidates = new Set<string>()
  for (const file of files) {
    const text = fs.readFileSync(path.join(docs, file), 'utf8')
    for (const token of text.match(TOKEN) ?? []) candidates.add(token)
  }
  const compiled = await compile(fs.readFileSync(entry, 'utf8'), {
    base: path.dirname(entry),
    onDependency: () => {}
  })
  const marks = fs.readFileSync(path.join(docs, MARKS), 'utf8')
  const rules = legacy(LAYERS + optimize(compiled.build([...candidates])).code) + optimize(marks).code
  const hand = fs.readFileSync(path.join(docs, HAND), 'base64')
  const face = `@font-face{font-family:Kalam;font-weight:400;src:url(data:font/woff2;base64,${hand}) format('woff2')}\n`
  return KATEX.importedBy(TALK_SHEET) + rules + face
}
