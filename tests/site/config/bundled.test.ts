import fs from 'node:fs'
import path from 'node:path'

import type { Rolldown } from 'vite'
import { describe, expect, vi } from 'vitest'

import { bundled, recorded } from '../../../docs/.vitepress/lib/config/bundled.ts'
import { repoRoot } from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { test } from '../common/harness/checkout.ts'

type Bundle = Rolldown.OutputBundle

/**
 * A package's files under `node_modules` below `at`, its manifest stating
 * `license` and its license text the lines `text` gives.
 */
function installed(at: string, license: string, text?: string): Record<string, string> {
  return {
    [`${at}/package.json`]: JSON.stringify({ license }),
    ...(text ? { [`${at}/LICENSE`]: text } : {})
  }
}

const COPIED = {
  'docs/.vitepress/lib/rendered/.gitkeep': '',
  ...installed('docs/node_modules/@fontsource/kalam', 'OFL-1.1'),
  ...installed('docs/node_modules/@iconify-json/simple-icons', 'CC0-1.0'),
  ...installed(
    'docs/node_modules/katex',
    'MIT',
    'MIT License\n\nCopyright (c) 2013 Khan\n\nThe above copyright notice.\n'
  ),
  ...installed(
    'docs/node_modules/tailwindcss',
    'MIT',
    'Copyright (c) Tailwind Labs, Inc.\nCOPYRIGHT HOLDERS BE LIABLE\n'
  )
}

/**
 * The record of the packages the bundle carries, in the folder `docs`.
 */
const recordIn = (docs: string): string => path.join(docs, '.vitepress', 'lib', 'rendered', 'bundled.json')

/**
 * A client's build holding one chunk over `modules`, each under the length the
 * build rendered of it, and one asset taken from `sources`.
 */
function bundleOf(modules: Record<string, number>, sources: string[] = []): Bundle {
  return {
    'app.js': {
      modules: Object.fromEntries(Object.entries(modules).map(([id, renderedLength]) => [id, { renderedLength }])),
      type: 'chunk'
    },
    'face.woff': { originalFileNames: sources, type: 'asset' }
  } as unknown as Bundle
}

describe('the packages the bundle carries', () => {
  test('names each package a rendered module or an asset comes from, beside those the build copies', ({ checkout }) => {
    const { root } = checkout({
      ...COPIED,
      ...installed('node_modules/.bun/vue@3/node_modules/@vue/shared', 'MIT', 'Copyright (c) 2018 Evan\n'),
      ...installed(
        'node_modules/fonts',
        'OFL-1.1',
        'Copyright 2017 A (https://a.org) A-Italic[wght].ttf: Copyright 2017 A (https://a.org)\n'
      ),
      ...installed('node_modules/shaken', 'MIT', 'Copyright 2020 B\n')
    })
    const docs = path.join(root, 'docs')

    expect(
      recorded(
        bundleOf(
          {
            '/own/module.ts': 10,
            [`${root}/node_modules/.bun/vue@3/node_modules/@vue/shared/dist/a.js`]: 10,
            [`${root}/node_modules/shaken/index.js`]: 0
          },
          ['../../node_modules/fonts/files/a.woff2', 'pages/own.png']
        ),
        [],
        path.join(docs, 'pages'),
        docs
      )
    ).toStrictEqual({
      '@fontsource/kalam': { copyrights: [], license: 'OFL-1.1' },
      '@iconify-json/simple-icons': { copyrights: [], license: 'CC0-1.0' },
      '@vue/shared': { copyrights: ['Copyright (c) 2018 Evan'], license: 'MIT' },
      fonts: { copyrights: ['Copyright 2017 A (https://a.org)'], license: 'OFL-1.1' },
      katex: { copyrights: ['Copyright (c) 2013 Khan'], license: 'MIT' },
      tailwindcss: { copyrights: ['Copyright (c) Tailwind Labs, Inc.'], license: 'MIT' }
    })
  })
})

describe('the packages only a stylesheet brings in', () => {
  test('names a package only a sheet of the module graph comes from, passing over its other modules', ({
    checkout
  }) => {
    const { root } = checkout({
      ...COPIED,
      ...installed('node_modules/plain', 'MIT', 'Copyright 2020 C\n'),
      ...installed('node_modules/queried', 'MIT', 'Copyright 2020 D\n'),
      ...installed('node_modules/styled', 'MIT', 'Copyright 2020 E\n')
    })
    const docs = path.join(root, 'docs')

    expect(
      Object.keys(
        recorded(
          bundleOf({}),
          [
            `${root}/node_modules/plain/a.css`,
            `${root}/node_modules/queried/a.css?inline`,
            `${root}/node_modules/styled/a.scss?used`,
            `${root}/node_modules/shaken/a.js`,
            `${root}/node_modules/shaken/a.css.js`
          ],
          docs,
          docs
        )
      )
    ).toStrictEqual([
      '@fontsource/kalam',
      '@iconify-json/simple-icons',
      'katex',
      'plain',
      'queried',
      'styled',
      'tailwindcss'
    ])
  })
})

/**
 * Rewrites the record at `file` on one line, each package's fields reversed.
 */
function relaid(file: string): void {
  const held = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, object>
  const reversed = Object.entries(held).map(([name, carried]) => [
    name,
    Object.fromEntries(Object.entries(carried).toReversed())
  ])
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(reversed)))
}

/**
 * Runs the build of the environment `name` over an empty bundle and the module
 * graph `modules` against the record in the folder `docs`, reading back how it
 * failed the build.
 */
function built(docs: string, root: string, name = 'client', modules: string[] = []): ReturnType<typeof vi.fn> {
  const error = vi.fn<(message: string) => void>()
  const plugin = bundled(docs)
  plugin.configResolved({ root })
  plugin.generateBundle.call(
    { environment: { name }, error, getModuleIds: () => modules } as never,
    {} as never,
    bundleOf({})
  )
  return error
}

describe('the plugin holding the record to the bundle', () => {
  test('rewrites a differing record and fails the build, then passes over the record it wrote', ({ checkout }) => {
    const { root } = checkout(COPIED)
    const docs = path.join(root, 'docs')
    const [declaration] = fs.globSync('src/**/licenses.toml', { cwd: repoRoot(import.meta.url) })

    expect(built(docs, root)).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`list each package in ${declaration}.`)
    )
    expect(Object.keys(JSON.parse(fs.readFileSync(recordIn(docs), 'utf8')) as object)).toContain('katex')
    expect(built(docs, root)).not.toHaveBeenCalled()
  })

  test('fails the build over a package only a sheet of the module graph comes from', ({ checkout }) => {
    const { root } = checkout({ ...COPIED, ...installed('node_modules/sheets', 'MIT', 'Copyright 2020 C\n') })
    const docs = path.join(root, 'docs')

    built(docs, root)
    expect(built(docs, root, 'client', [`${root}/node_modules/sheets/a.css`])).toHaveBeenCalledOnce()
    expect(Object.keys(JSON.parse(fs.readFileSync(recordIn(docs), 'utf8')) as object)).toContain('sheets')
  })

  test('passes over a record holding the same values in another layout', ({ checkout }) => {
    const { root } = checkout(COPIED)
    const docs = path.join(root, 'docs')

    built(docs, root)
    relaid(recordIn(docs))
    expect(built(docs, root)).not.toHaveBeenCalled()
  })

  test('leaves the record alone beside the server’s build', ({ checkout }) => {
    const { root } = checkout(COPIED)
    const docs = path.join(root, 'docs')

    expect(built(docs, root, 'ssr')).not.toHaveBeenCalled()
    expect(fs.existsSync(recordIn(docs))).toBe(false)
  })
})
