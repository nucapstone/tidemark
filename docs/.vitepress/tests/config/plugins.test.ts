import { execFileSync }               from 'node:child_process'
import { existsSync, readFileSync }   from 'node:fs'
import { dirname, join, matchesGlob } from 'node:path'
import { describe, expect, it }       from 'vitest'

import { SHEETS, layered, legacyLayer, stylesheets } from '../../lib/config/plugins.ts'
import { lettersCss }                                from '../../lib/shared/drawing/letters.ts'
import { themedCss }                                 from '../../lib/shared/drawing/sheet.ts'
import { facesCss }                                  from '../../lib/shared/identity/faces.ts'
import { docsDir }                                   from '../../lib/shared/site/paths.ts'
import { Sheet }                                     from '../common/sheet/sheet.ts'

const DOCS   = docsDir(import.meta.url)
const THEME  = readFileSync(new URL('../../theme/index.ts', import.meta.url), 'utf8')
const TOKENS = readFileSync(new URL('../../theme/styles/doc/tokens.css', import.meta.url), 'utf8')

const { load, resolveId } = stylesheets()

/**
 * Each file sitting beside a folder under `.vitepress/` or `classroom/`, by a
 * pattern on its path from `docs/`, beside why it stays there rather than in
 * the folder of its feature: a lone core file a `core/` or `common/` folder
 * would hold by itself, a file whose place a tool fixes with no setting that
 * moves it, a tool's configuration no setting of its own moves into `config/`,
 * or the test of one of those, in the place mirroring it.
 */
const LOOSE: Readonly<Record<string, string>> = {
  '.vitepress/config.ts'                                    : 'VitePress reads the configuration only there',
  '.vitepress/tests/classroom/presentations/*/index.test.ts' : 'Tests a talk’s page in the place mirroring it',
  '.vitepress/tests/config.test.ts'                         : 'Tests the configuration in the place mirroring it',
  '.vitepress/tests/package.test.ts'                        : 'Tests the manifest in the place mirroring it',
  '.vitepress/tests/theme/index.test.ts'                    : 'Tests the theme in the place mirroring it',
  '.vitepress/theme/index.ts'                               : 'VitePress loads the theme only from there',
  '.vitepress/tsconfig.json'                                : 'An editor finds it by walking up from a module',
  'classroom/presentations/*/index.html'                    : 'Vite builds the page at the talk folder’s root',
  'classroom/presentations/*/index.ts'                      : 'A lone core file, the module the page loads'
}

/**
 * Every file under `.vitepress/` and `classroom/` that git tracks or would
 * track, by its path from `docs/`, so a file `.gitignore` leaves out, such as
 * the built site, counts for nothing.
 */
const TRACKED = execFileSync(
  'git', ['ls-files', '-z', '--cached', '--exclude-standard', '--others', '.vitepress', 'classroom'],
  { cwd: DOCS, encoding: 'utf8' }
).split('\0').filter(file => file && existsSync(join(DOCS, file)))

/**
 * Every folder above `folder`, up to the folder the paths are read from.
 */
const above = (folder: string): string[] => folder === '.' ? [] : [dirname(folder), ...above(dirname(folder))]

/**
 * Each of `files` sitting in a folder that also holds a folder with a file
 * anywhere beneath it.
 */
const beside = (files: string[]): string[] => {
  const holding = new Set(files.flatMap(file => above(dirname(file))))
  return files.filter(file => holding.has(dirname(file)))
}

/**
 * What the legacy layer for `entry` makes of the sheet `code` at `id`.
 */
const laid = (code: string, id: string, entry?: string): unknown =>
  (legacyLayer(entry).transform as (code: string, id: string) => unknown)(code, id)

describe('stylesheets', () => {
  it.each([
    { sheet: facesCss,   virtual: 'virtual:tidemark-faces.css'    },
    { sheet: lettersCss, virtual: 'virtual:tidemark-letters.css'  },
    { sheet: themedCss,  virtual: 'virtual:tidemark-recorder.css' }
  ])('serves $virtual under its own module id, which the theme imports', async ({ sheet, virtual }) => {
    expect(await load(resolveId(virtual)!)).toBe(await sheet())
    expect(THEME.split('\n')).toContain(`import '${virtual}'`)
  })

  it.each(['./styles/doc/tokens.css', 'virtual:other.css'])('leaves %s to the next resolver', id => {
    expect(resolveId(id)).toBeUndefined()
    expect(load(id)).toBeUndefined()
  })

  it('serves the drawings’ font stacks for the site’s own faces to fall back on', async () => {
    const served = Object.keys(Sheet.read(await themedCss()).declaredFor())
      .filter(name => name.startsWith('--tm-font-'))
    const read   = [...Sheet.read(facesCss()).reads].filter(name => name.startsWith('--tm-font-'))
    expect(served).toStrictEqual(['--tm-font-mono', '--tm-font-serif'])
    expect(Object.keys(Sheet.read(TOKENS).declaredFor()).filter(name => served.includes(name)))
      .toStrictEqual([])
    expect(read.toSorted()).toStrictEqual(served)
  })
})

describe('legacyLayer', () => {
  it('lays a sheet beneath the utilities, importing what it imports into the same layer', () => {
    expect(laid("@import 'a.css';\n.b { c: d }", '/x/theme/styles/layout/page.css')).toStrictEqual({
      code : "@import 'a.css' layer(legacy);\n@layer legacy {\n\n.b { c: d }\n}\n",
      map  : null
    })
  })

  it('lays a component’s own style block beneath the utilities as it lays a sheet', () => {
    expect(laid('.b { c: d }', '/x/Badge.vue?vue&type=style&index=0&lang.css')).not.toBeNull()
  })

  it.each([
    { id: '/x/theme/tailwind/site.css',             reading: 'the sheet declaring the layers'       },
    { id: '/x/theme/styles/layout/page.css?raw',    reading: 'a sheet a module reads as text'       },
    { id: '/x/theme/styles/layout/page.css?url',    reading: 'a sheet a module reads as an address' },
    { id: '/x/theme/styles/layout/page.css?inline', reading: 'a sheet a module inlines'             },
    { id: '/x/theme/index.ts',                      reading: 'a module that is no sheet'            }
  ])('leaves $reading as it stands', ({ id }) => {
    expect(laid('.b { c: d }', id)).toBeNull()
  })
})

describe('a talk built on the site', () => {
  const talk = 'classroom/presentations/styles/stage/stage.css'

  it('leaves the talk’s own sheet out of the legacy layer, as the site leaves its own', () => {
    expect(laid('.b { c: d }', `/x/${talk}`, talk)).toBeNull()
    expect(laid('.b { c: d }', '/x/.vitepress/theme/tailwind/site.css', talk)).not.toBeNull()
  })

  it('builds the utilities through Tailwind ahead of the legacy layer for the sheet it is given', () => {
    expect(layered(talk).map(plugin => (plugin as { name?: string }).name)).toContain('tidemark-legacy-layer')
  })
})

describe('where the files sit', () => {
  it('keeps every sheet the site and the talks build from in a folder holding no module', () => {
    const sheets  = TRACKED.filter(file => file.endsWith('.css'))
    const modular = new Set(TRACKED.filter(file => /\.(?:ts|vue)$/u.test(file)).map(file => dirname(file)))
    const mixed   = [...new Set(sheets.map(sheet => dirname(sheet)))].filter(folder => modular.has(folder))
    expect([sheets.length > 20, mixed]).toStrictEqual([true, []])
  })

  it('finds a file beside a folder whose files all sit folders deeper', () => {
    expect(beside(['.vitepress/a/b/c/d.ts', '.vitepress/a/e.ts'])).toStrictEqual(['.vitepress/a/e.ts'])
  })

  it('keeps every file in the folder of its feature but those the tree declares beside a folder', () => {
    const loose    = beside(TRACKED)
    const declared = Object.keys(LOOSE)
    const strays   = loose.filter(file => !declared.some(pattern => matchesGlob(file, pattern)))
    const stale    = declared.filter(pattern => !loose.some(file => matchesGlob(file, pattern)))
    expect([strays, stale]).toStrictEqual([[], []])
  })
})

describe('the sheets the site serves', () => {
  it.each(Object.keys(SHEETS))('writes %s from declared values alone', async id => {
    expect(Sheet.read(await SHEETS[id]!()).literals).toStrictEqual([])
  })
})
