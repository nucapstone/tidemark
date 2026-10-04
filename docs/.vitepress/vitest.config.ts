import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

import { buildSidebar }              from './lib/config/navigation.ts'
import { buildPlates, plateModules } from './lib/config/plates.ts'
import { stylesheets }               from './lib/config/stylesheets.ts'
import { projectFacts }              from './lib/shared/site/manifest.ts'
import { cacheDir, pagesDir }        from './lib/shared/site/paths.ts'

const { gate, sheet } = projectFacts(import.meta.url)
const pages           = pagesDir(import.meta.url)

export default defineConfig({
  cacheDir : cacheDir(import.meta.url, 'vitest'),
  plugins  : [stylesheets(), plateModules(await buildPlates(await buildSidebar(pages), pages))],
  test     : {
    expect              : { requireAssertions: true },
    include             : ['.vitepress/tests/**/*.test.ts'],
    pool                : 'threads',
    resolveSnapshotPath : (testPath, extension) => testPath + extension,
    restoreMocks        : true,
    sequence            : { shuffle: true },
    setupFiles          : ['.vitepress/tests/common/matchers.ts'],
    unstubEnvs          : true,
    unstubGlobals       : true,

    coverage: {
      include          : ['.vitepress/lib/**', '.vitepress/theme/**'],
      provider         : 'v8',
      reportOnFailure  : true,
      reportsDirectory : cacheDir(import.meta.url, 'coverage/site'),
      thresholds       : { branches: gate, functions: gate, lines: gate, statements: gate },

      reporter: [
        'text',
        'json-summary',
        'html',
        [
          fileURLToPath(new URL('lib/config/coverage.ts', import.meta.url)),
          {
            sheet,
            title : `Site coverage of ${process.env.COMMIT ?? 'the working tree'}`
          }
        ]
      ]
    },

    reporters: process.env.GITHUB_ACTIONS
             ? ['default', ['github-actions', { jobSummary: { enabled: false } }]]
             : ['default']
  }
})
