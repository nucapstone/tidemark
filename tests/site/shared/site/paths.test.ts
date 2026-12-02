import os                from 'node:os'
import path              from 'node:path'
import { pathToFileURL } from 'node:url'

import { describe, expect } from 'vitest'

import * as paths from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { test }   from '../../common/harness/checkout.ts'

describe('repoRoot', () => {
  test('climbs from a module to the directory holding .git', ({ checkout }) => {
    const { metaUrl, root } = checkout()
    expect(paths.repoRoot(metaUrl)).toBe(root)
  })

  test('names the module when no directory above it holds .git', () => {
    const orphan = pathToFileURL(path.join(os.tmpdir(), 'tidemark-orphan', 'config.ts')).href
    expect(() => paths.repoRoot(orphan)).toThrow(`no repository root above ${orphan}`)
  })
})

describe('the directories resolved from the root', () => {
  test.for([
    { expected: ['.cache', 'vitest'],        resolve: (url: string) => paths.cacheDir(url, 'vitest')        },
    { expected: ['.cache', 'coverage/site'], resolve: (url: string) => paths.cacheDir(url, 'coverage/site') },
    { expected: ['docs'],                    resolve: paths.docsDir                                         },
    { expected: ['docs', 'pages'],           resolve: paths.pagesDir                                        },
    { expected: ['docs', 'public'],          resolve: paths.publicDir                                       },
    { expected: ['docs', '.vitepress'],      resolve: paths.siteDir                                         }
  ])('resolves $expected beneath the root', ({ expected, resolve }, { checkout }) => {
    const { metaUrl, root } = checkout()
    expect(resolve(metaUrl)).toBe(path.join(root, ...expected))
  })
})
