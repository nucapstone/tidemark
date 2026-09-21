import os                from 'node:os'
import path              from 'node:path'
import { pathToFileURL } from 'node:url'

import { describe, expect } from 'vitest'

import { cacheDir, docsDir, pagesDir, repoRoot } from '../../lib/shared/paths.ts'
import { test }                                  from '../common/checkout.ts'

describe('repoRoot', () => {
  test('climbs from a module to the directory holding .git', ({ checkout }) => {
    const { metaUrl, root } = checkout()
    expect(repoRoot(metaUrl)).toBe(root)
  })

  test('names the module when no directory above it holds .git', () => {
    const orphan = pathToFileURL(path.join(os.tmpdir(), 'tidemark-orphan', 'config.ts')).href
    expect(() => repoRoot(orphan)).toThrow(`no repository root above ${orphan}`)
  })
})

describe('the directories resolved from the root', () => {
  test.for([
    { expected: ['.cache', 'vitest'],          resolve: (url: string) => cacheDir(url, 'vitest') },
    { expected: ['.cache', 'coverage/site'],   resolve: (url: string) => cacheDir(url, 'coverage/site') },
    { expected: ['docs'],                      resolve: docsDir },
    { expected: ['docs', 'pages'],             resolve: pagesDir }
  ])('resolves $expected beneath the root', ({ expected, resolve }, { checkout }) => {
    const { metaUrl, root } = checkout()
    expect(resolve(metaUrl)).toBe(path.join(root, ...expected))
  })
})
