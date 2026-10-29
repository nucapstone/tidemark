import { glob, readFile } from 'node:fs/promises'
import path               from 'node:path'

import { PACKAGE, PIECES } from '@tidemark/kit/pieces'
import type { PageData }   from 'vitepress'
import { parseSync }       from 'vite'

import { KIT_KEY, type Readers } from '../shared/site/content-schemas.ts'
import { withPlaced }            from './placements.ts'

/**
 * Where the modules that may read the kit sit under `docs/`, meaning the
 * theme, the pure modules beside it, and the talks, each with its tests and
 * the catalog page's own widget left out, since the catalog sets every piece
 * out.
 */
const READING = ['.vitepress/theme/**/*.{ts,tsx}', '.vitepress/lib/**/*.{ts,tsx}', 'classroom/presentations/**/*.{ts,tsx}']
const LEFT    = ['**/tests/**', '**/node_modules/**', '.vitepress/theme/components/identity/kit/**']
const ENTRY   = `${PACKAGE}/`

/**
 * The key of every piece of `entry` whose exports hold `name`, or of every
 * piece of the entry where `name` is absent, as a namespace import reads them
 * all.
 */
const piecesOf = (entry: string, name?: string): string[] => PIECES
  .filter(piece => piece.entry === entry && (name === undefined || piece.exports.includes(name)))
  .map(piece => piece.key)

/**
 * The key of every piece `source` imports a value of through one of the kit's
 * entries, read off its import declarations as Vite's parser reads them,
 * leaving out a type it imports, which renders nothing of the piece.
 */
function readIn(file: string, source: string): string[] {
  const { program } = parseSync(file, source)
  return program.body.flatMap((node) => {
    if (node.type !== 'ImportDeclaration' || node.importKind === 'type' || !node.source.value.startsWith(ENTRY)) return []
    const entry = node.source.value.slice(ENTRY.length)
    return node.specifiers.flatMap((specifier) => {
      if (specifier.type !== 'ImportSpecifier') return piecesOf(entry)
      if (specifier.importKind === 'type') return []
      return piecesOf(entry, specifier.imported.type === 'Identifier' ? specifier.imported.name : specifier.imported.value)
    })
  })
}

/**
 * Reads every module of the site and of the talks that imports a piece of the
 * kit, under the piece's key, each module as its path under `docs`, sorted,
 * and every piece no module reads under an empty list.
 *
 * Args:
 *   docs : The folder holding the site and the talks.
 */
export async function readersOf(docs: string): Promise<Readers> {
  const readers = new Map(PIECES.map(piece => [piece.key, new Set<string>()]))
  for await (const file of glob(READING, { cwd: docs, exclude: LEFT })) {
    for (const key of readIn(file, await readFile(path.join(docs, file), 'utf8'))) readers.get(key)!.add(file)
  }
  return Object.fromEntries([...readers].map(([key, files]) => [key, [...files].toSorted()]))
}

/**
 * Gives the page the catalog of the kit is placed on the modules reading
 * each piece, and leaves every other page as it was written.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   readers : The modules `readersOf` reads.
 */
export function withKit(
  page    : Pick<PageData, 'frontmatter' | 'relativePath'>,
  readers : Readers
): Partial<PageData> | undefined {
  return withPlaced(page, 'kit', KIT_KEY, readers)
}
