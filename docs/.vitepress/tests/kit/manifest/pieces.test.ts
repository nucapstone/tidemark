import * as chrome                              from '@tidemark/kit/chrome'
import * as controls                            from '@tidemark/kit/controls'
import * as drawing                             from '@tidemark/kit/drawing'
import * as motion                              from '@tidemark/kit/motion'
import { ENTRIES, type EntryKey, KEYS, PIECES } from '@tidemark/kit/pieces'
import { parseSync }                           from 'vite'
import { describe, expect, it }                 from 'vitest'

const MODULES: Record<EntryKey, object> = { chrome, controls, drawing, motion }

/**
 * Every module the kit's entries gather from, under its path from the kit's
 * folder, as in `controls/choice.tsx`.
 */
const SOURCES = Object.fromEntries(Object.entries(import.meta.glob<object>('../../../../kit/*/*.{ts,tsx}', { eager: true }))
  .map(([file, module]) => [file.replace('../../../../kit/', ''), module]))

/**
 * Every module the kit's entries gather from, as written, under its path from
 * the kit's folder.
 */
const WRITTEN = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../../kit/*/*.{ts,tsx}', { eager: true, import: 'default', query: '?raw' }))
  .map(([file, text]) => [file.replace('../../../../kit/', ''), text]))

/**
 * Reads the Zag.js machine each of `files` imports off its import
 * declarations, as Vite's parser reads them, leaving out the core and the Vue
 * adapter every machine runs through.
 */
const machinesIn = (files: readonly string[]): string[] => [...new Set(files.flatMap(file => parseSync(file, WRITTEN[file]!).program.body
  .flatMap(node => node.type === 'ImportDeclaration' && node.source.value.startsWith('@zag-js/') ? [node.source.value.slice('@zag-js/'.length)] : [])
  .filter(name => !['core', 'vue'].includes(name))))]

describe('the declaration beside each entry', () => {
  it.each(KEYS)('declares every export of %s once, and none it lacks', (entry) => {
    const declared = ENTRIES[entry].pieces.flatMap(piece => piece.exports)
    expect(declared.toSorted()).toStrictEqual(Object.keys(MODULES[entry]).toSorted())
  })

  it.each(PIECES.map(piece => [piece.key, piece] as const))(
    'finds every export of %s in the files it declares',
    (_key, piece) => {
      const held = new Set(piece.sources.flatMap(source => Object.keys(SOURCES[`${piece.entry}/${source}`]!)))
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
