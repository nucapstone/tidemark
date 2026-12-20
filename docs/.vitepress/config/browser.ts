import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

import { cacheDir, repoRoot } from '../lib/shared/site/paths.ts'

const file = (name: string) => fileURLToPath(new URL(name, import.meta.url))
const directory = 'tests/site/browser'
const schemes = ['light', 'dark']

export default defineConfig({
  cacheDir: cacheDir(import.meta.url, 'browser'),
  root: repoRoot(import.meta.url),
  test: {
    allowOnly: false,
    globalSetup: file('./session.ts'),
    reporters: ['default', file('../../../tests/site/common/browser/reporter.ts')],
    testTimeout: 30_000,
    expect: { poll: { timeout: 5000 } },
    projects: [
      ...schemes.map(name => ({
        test: { name, include: [`${directory}/{axe,previews}.spec.ts`] }
      })),
      {
        test: {
          name: 'width',
          include: [`${directory}/*.spec.ts`],
          exclude: [`${directory}/{axe,previews}.spec.ts`]
        }
      }
    ]
  }
})
