import { posix } from 'node:path'

import { ENTRIES, KEYS, PIECES }  from '@tidemark/kit/pieces'
import { type ESTree, parseSync } from 'vite'
import { describe, expect, it }   from 'vitest'

/**
 * Every module the kit's entries gather from, as written, under its path from
 * the kit's folder, as in `controls/choice.tsx`.
 */
const WRITTEN = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../../docs/kit/*/*.{ts,tsx}', { eager: true, import: 'default', query: '?raw' }))
  .map(([file, text]) => [file.replace('../../../../docs/kit/', ''), text]))

/**
 * The names `declaration` binds, as an export declaration holding it exports
 * them.
 */
const boundBy = (declaration: ESTree.Declaration): string[] =>
  ('declarations' in declaration ? declaration.declarations.map(({ id }) => id) : [declaration.id])
    .flatMap(id => id?.type === 'Identifier' ? [id.name] : [])

/**
 * Reads every name `file` exports, its types among them, off its export
 * declarations as Vite's parser reads them, following each `export *` into the
 * module it names.
 */
const exportsOf = (file: string): string[] => parseSync(file, WRITTEN[file]!).program.body.flatMap((node) => {
  if (node.type === 'ExportAllDeclaration') return exportsOf(posix.join(posix.dirname(file), node.source.value))
  if (node.type !== 'ExportNamedDeclaration') return []
  return node.declaration
    ? boundBy(node.declaration)
    : node.specifiers.map(({ exported }) => exported.type === 'Identifier' ? exported.name : exported.value)
})

/**
 * Reads the Zag.js machine each of `files` imports off its import
 * declarations, as Vite's parser reads them, leaving out the core and the Vue
 * adapter every machine runs through.
 */
const machinesIn = (files: readonly string[]): string[] => [...new Set(files.flatMap(file => parseSync(file, WRITTEN[file]!).program.body
  .flatMap(node => node.type === 'ImportDeclaration' && node.source.value.startsWith('@zag-js/') ? [node.source.value.slice('@zag-js/'.length)] : [])
  .filter(name => !['core', 'vue'].includes(name))))]

describe('the declaration beside each entry', () => {
  it.each(KEYS)('declares every export of %s once, its types among them, and none it lacks', (entry) => {
    const declared = ENTRIES[entry].pieces.flatMap(piece => piece.exports)
    expect(declared.toSorted()).toStrictEqual(exportsOf(`${entry}/index.ts`).toSorted())
  })

  it.each(PIECES.map(piece => [piece.key, piece] as const))(
    'finds every export of %s in the files it declares',
    (_key, piece) => {
      const held = new Set(piece.sources.flatMap(source => exportsOf(`${piece.entry}/${source}`)))
      expect(piece.exports.filter(name => !held.has(name))).toStrictEqual([])
    })

  it.each(PIECES.map(piece => [piece.key, piece] as const))(
    'names the machine %s runs on, or none where its files import none',
    (_key, piece) => {
      expect(machinesIn(piece.sources.map(source => `${piece.entry}/${source}`))).toStrictEqual([piece.machine].filter(Boolean))
    })

  it('gives every piece a key of its own and at least one example', () => {
    expect(new Set(PIECES.map(piece => piece.key)).size).toBe(PIECES.length)
    expect(PIECES.filter(piece => piece.examples.length === 0)).toStrictEqual([])
  })
})

describe('the entries the kit exports', () => {
  it.each(['controls/switch.tsx', 'chrome/card.tsx', 'drawing/svg.ts', 'styles/surfaces.css'])(
    'refuses a deep import of %s, which no entry names',
    async (deep) => {
      await expect(import(
        /* @vite-ignore */
        `@tidemark/kit/${deep}`
      )).rejects.toThrow(/specifier|exported/u)
    })
})
