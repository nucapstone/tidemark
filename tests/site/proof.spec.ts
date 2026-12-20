import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { siteDir } from '../../docs/.vitepress/lib/shared/site/paths.ts'
import { inlineStyles, missingSlots, pageParts, undeclared, unpainted } from './common/proof.ts'
import { Sheet } from './common/sheet/sheet.ts'

const dist = join(siteDir(import.meta.url), 'dist')
const files = (pattern: string) => globSync(pattern, { cwd: dist }).toSorted()
const read = (file: string) => readFileSync(join(dist, file), 'utf8')
const sheets = files('**/*.css').map(file => ({ file, sheet: Sheet.read(read(file)) }))
const painted = new Set(sheets.flatMap(({ sheet }) => [...sheet.classes]))
const pages = files('**/*.html')

it('sets every drawing slot under the dark class', () => {
  expect(sheets.length).toBeGreaterThan(0)
  expect(missingSlots(sheets.map(({ sheet }) => sheet))).toStrictEqual([])
})

it.each(sheets)('$file uses declared values and follows the page scheme', ({ sheet }) => {
  expect(undeclared(sheet, true)).toStrictEqual({ literals: [], scheme: [] })
})

let inProse = false
for (const file of pages) {
  const page = read(file)
  const parts = pageParts(page)
  inProse ||= parts.inProse
  describe(`page ${file}`, () => {
    it('embeds its drawings and paints every mark', () => {
      expect(parts.images).toStrictEqual([])
      expect(unpainted(page, painted)).toStrictEqual([])
    })
    it('uses declared styles, graduated opacity and rounded coordinates', () => {
      expect(inlineStyles(page)).toStrictEqual({ lengths: [], tints: [], opacity: [], coordinates: [] })
    })
    parts.drawings.forEach((drawing, index) => {
      it(`drawing ${index + 1} is painted by the served sheet`, () => {
        expect(unpainted(drawing, painted)).toStrictEqual([])
      })
    })
    parts.blocks.forEach((css, index) => {
      it(`style block ${index + 1} follows the page scheme and declares its values`, () => {
        expect(undeclared(Sheet.read(css), false)).toStrictEqual({ literals: [], scheme: [] })
      })
    })
  })
}

it('places a drawing inside the prose container', () => {
  expect(inProse).toBe(true)
})
