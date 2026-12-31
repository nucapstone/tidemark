import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { defineConfig } from 'vitest/config'

import talk from '../../classroom/presentations/config/vite.config.ts'
import { unrecorded } from '../lib/config/loaders.ts'
import { components, stylesheets } from '../lib/config/plugins.ts'
import { placedModule } from '../lib/config/sandbox.ts'
import { projectFacts } from '../lib/shared/site/manifest.ts'
import { cacheDir } from '../lib/shared/site/paths.ts'

const reporters = ['default', fileURLToPath(new URL('../lib/config/workers.ts', import.meta.url))]
const { gate, sheet } = projectFacts(import.meta.url)
const shikiWasm = createRequire(import.meta.resolve('vitepress')).resolve('shiki/wasm')

export default defineConfig({
  cacheDir: cacheDir(import.meta.url, 'vitest'),
  define: talk.define,
  resolve: { alias: [{ find: /^vue$/u, replacement: fileURLToPath(import.meta.resolve('vue')) }] },
  // The suite serves the sandbox's module holding no page's frontmatter, which only the site's own build fills.
  plugins: [stylesheets(), components(), placedModule({}), unrecorded()],
  test: {
    // Shiki needs Node's Response.bytes() before happy-dom replaces Response in each worker.
    execArgv: ['--import', pathToFileURL(shikiWasm).href],
    expect: { requireAssertions: true },
    forceRerunTriggers: [
      '**/.github/*.md',
      '**/.mise/**',
      '**/.vitepress/**/*.css',
      '**/.vitepress/config/**',
      '**/.vitepress/lib/config/**',
      '**/bun.lock',
      '**/kit/**/*.css',
      '**/package.json',
      '**/pages/**/*.md',
      '**/pyproject.toml',
      '**/tables/**',
      '**/tests/site/**/*.snap',
      '**/{vitest,vite}.config.*'
    ],
    fsModuleCache: true,
    fsModuleCachePath: cacheDir(import.meta.url, 'vitest/modules'),
    include: process.env.SITE_PROOF ? ['tests/site/proof.spec.ts'] : ['tests/site/**/*.test.ts'],
    isolate: false,
    pool: 'threads',
    resolveSnapshotPath: (testPath, extension) => testPath + extension,
    restoreMocks: true,
    sequence: { shuffle: true },
    // Run the client router with the test site's data in place of the build's virtual module.
    server: { deps: { inline: [/vitepress\/dist\/client\/app\//u] } },
    setupFiles: ['matchers.ts', 'modules.ts'].map(file =>
      fileURLToPath(new URL(`../../../tests/site/common/harness/${file}`, import.meta.url))
    ),
    testTimeout: 60_000,
    unstubEnvs: true,
    unstubGlobals: true,

    coverage: {
      include: [
        'tests/site/common/proof.ts',
        'docs/.vitepress/{lib,theme}/**/*.{ts,tsx}',
        'docs/classroom/presentations/**/*.ts',
        'docs/kit/{chrome,controls,drawing,motion}/**/*.{ts,tsx}'
      ],
      exclude: ['**/*.data.ts'],
      provider: 'v8',
      reportOnFailure: true,
      reportsDirectory: cacheDir(import.meta.url, 'coverage/site'),
      thresholds: { branches: gate, functions: gate, lines: gate, statements: gate },

      reporter: [
        'text',
        'json-summary',
        'html',
        [
          fileURLToPath(new URL('../lib/config/coverage.ts', import.meta.url)),
          {
            sheet,
            title: `Site coverage of ${process.env.COMMIT ?? 'the working tree'}`
          }
        ]
      ]
    },

    reporters: process.env.GITHUB_ACTIONS
      ? [...reporters, ['github-actions', { jobSummary: { enabled: false } }]]
      : reporters
  }
})
