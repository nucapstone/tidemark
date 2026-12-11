import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

import talk                        from '../../classroom/presentations/config/vite.config.ts'
import { unrecorded }              from '../lib/config/loaders.ts'
import { components, stylesheets } from '../lib/config/plugins.ts'
import { placedModule }            from '../lib/config/sandbox.ts'
import { projectFacts }            from '../lib/shared/site/manifest.ts'
import { cacheDir }                from '../lib/shared/site/paths.ts'

const vue             = fileURLToPath(new URL('../../node_modules/vue/index.mjs', import.meta.url))
const reporters       = ['default', fileURLToPath(new URL('../lib/config/workers.ts', import.meta.url))]
const { gate, sheet } = projectFacts(import.meta.url)

export default defineConfig({
  cacheDir : cacheDir(import.meta.url, 'vitest'),
  define   : talk.define,
  // The JSX plugin's SSR helper has no file to resolve `vue` from, so the site's own copy is named.
  resolve  : { alias: [{ find: /^vue$/u, replacement: vue }] },
  // The suite serves the sandbox's module holding no page's frontmatter, which only the site's own build fills.
  plugins  : [stylesheets(), components(), placedModule({}), unrecorded()],
  test     : {
    expect              : { requireAssertions: true },
    forceRerunTriggers  : [
      '**/.github/*.md', '**/.mise/**', '**/.vitepress/**/*.css', '**/.vitepress/config/**',
      '**/.vitepress/lib/config/**', '**/bun.lock', '**/kit/**/*.css', '**/package.json', '**/pages/**/*.md',
      '**/pyproject.toml', '**/tables/**', '**/tests/site/**/*.snap', '**/{vitest,vite}.config.*'
    ],
    include             : ['tests/site/**/*.test.ts'],
    isolate             : false,
    pool                : 'threads',
    resolveSnapshotPath : (testPath, extension) => testPath + extension,
    restoreMocks        : true,
    sequence            : { shuffle: true },
    setupFiles          : [
      fileURLToPath(new URL('../../../tests/site/common/harness/matchers.ts', import.meta.url)),
      fileURLToPath(new URL('../../../tests/site/common/harness/modules.ts', import.meta.url))
    ],
    testTimeout         : 60_000,
    unstubEnvs          : true,
    unstubGlobals       : true,

    coverage: {
      include          : [
        'docs/.vitepress/lib/**', 'docs/.vitepress/theme/**', 'docs/classroom/presentations/**/*.ts',
        'docs/kit/{chrome,controls,drawing,motion}/**'
      ],
      exclude          : ['**/*.data.ts'],
      provider         : 'v8',
      reportOnFailure  : true,
      reportsDirectory : cacheDir(import.meta.url, 'coverage/site'),
      thresholds       : { branches: gate, functions: gate, lines: gate, statements: gate },

      reporter: [
        'text',
        'json-summary',
        'html',
        [
          fileURLToPath(new URL('../lib/config/coverage.ts', import.meta.url)),
          {
            sheet,
            title : `Site coverage of ${process.env.COMMIT ?? 'the working tree'}`
          }
        ]
      ]
    },

    reporters: process.env.GITHUB_ACTIONS
             ? [...reporters, ['github-actions', { jobSummary: { enabled: false } }]]
             : reporters
  }
})
