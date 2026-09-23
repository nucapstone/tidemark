import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

import { stylesheets } from './lib/config/stylesheets.ts'
import { cacheDir }    from './lib/shared/paths.ts'

export default defineConfig({
  cacheDir : cacheDir(import.meta.url, 'vitest'),
  plugins  : [stylesheets()],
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
      thresholds       : { branches: 95, functions: 95, lines: 95, statements: 95 },

      reporter: [
        'text',
        'json-summary',
        'html',
        [
          fileURLToPath(new URL('lib/config/coverage.ts', import.meta.url)),
          {
            sheet : fileURLToPath(new URL('lib/shared/coverage.css', import.meta.url)),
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
