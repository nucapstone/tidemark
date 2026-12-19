import fs   from 'node:fs'
import path from 'node:path'

import { compile, optimize } from '@tailwindcss/node'

import { legacy } from './layer.ts'

/**
 * The embedded 2.0 talk sheet, relative to `docs/`.
 */
const ENTRY = 'classroom/presentations/styles/2.0/stage/embedded.css'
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
 * talk's sheets, and lays the compiled output in the `legacy` cascade layer.
 *
 * Args:
 *   docs: The absolute path of the repository's `docs/` folder.
 */
export async function compileTalkSheet(docs: string): Promise<string> {
  const entry      = path.join(docs, ENTRY)
  const files      = SOURCES.flatMap(pattern => fs.globSync(pattern, { cwd: docs }))
  const candidates = new Set<string>()
  for (const file of files) {
    const text = fs.readFileSync(path.join(docs, file), 'utf8')
    for (const token of text.match(TOKEN) ?? []) candidates.add(token)
  }
  const compiled = await compile(fs.readFileSync(entry, 'utf8'), {
    base         : path.dirname(entry),
    onDependency : () => {}
  })
  return legacy(optimize(compiled.build([...candidates])).code)
}
