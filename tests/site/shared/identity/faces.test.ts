import { createRequire } from 'node:module'

import { describe, expect, it } from 'vitest'

import * as faces from '../../../../docs/.vitepress/lib/shared/identity/faces.ts'
import { Sheet }  from '../../common/sheet/sheet.ts'

const required = createRequire(import.meta.url)
const ENTRIES  = Object.values(faces.FACES).flatMap(face =>
  face.entries.map(entry => `${face.package}/${entry}`))

describe('facesCss', () => {
  it('imports every entry of every face’s package ahead of the rule setting the faces', () => {
    const sheet = faces.facesCss()
    expect(sheet.split('\n').filter(line => line.startsWith('@import')))
      .toStrictEqual(ENTRIES.map(entry => `@import '${entry}';`))
    expect(sheet.indexOf(':root')).toBeGreaterThan(sheet.lastIndexOf('@import'))
  })

  it.each(ENTRIES)('imports %s, a stylesheet its package ships', entry => {
    expect(required.resolve(entry)).toMatch(/\.css$/u)
  })

  it('sets each kind of face on the property it reads, falling back on the reader’s own faces', () => {
    const set = Sheet.read(faces.facesCss()).declaredFor()
    expect(Object.fromEntries(Object.entries(set).map(([name, { reads }]) => [name, reads]))).toStrictEqual({
      '--tm-font-display'     : ['--tm-font-serif'],
      '--vp-font-family-base' : ['--tm-font-serif'],
      '--vp-font-family-mono' : ['--tm-font-mono']
    })
  })
})

describe('preloaded', () => {
  it.each([
    { file: 'literata-latin-opsz-normal.BHZsWIlc.woff2',      matched: true  },
    { file: 'young-serif-latin-400-normal.DIMmNPI9.woff2',    matched: true  },
    { file: 'literata-latin-opsz-italic.C0ffee34.woff2',      matched: false },
    { file: 'literata-greek-opsz-normal.C0ffee12.woff2',      matched: false },
    { file: 'jetbrains-mono-latin-wght-normal.C0ffee56.woff2', matched: false }
  ])('matches $file as the latin file of a face set above the fold: $matched', ({ file, matched }) => {
    expect(faces.preloaded().test(`/tidemark/assets/${file}`)).toBe(matched)
  })

  it('matches no file where no face is set above the fold', () => {
    const mono = faces.FACES.numerals
    expect(faces.preloaded({ numerals: mono, text: mono, title: mono })
      .test('/tidemark/assets/literata-latin-opsz-normal.BHZsWIlc.woff2')).toBe(false)
  })
})
