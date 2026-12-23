import { defineConfig } from 'knip/config'

import { FACES } from '../lib/shared/identity/faces.ts'

export default defineConfig({
  workspaces: {
    '.': {
      // Each talk under `classroom/presentations/` is a page of its own that the package's Vite configuration builds,
      // and VitePress loads the file naming each page a dynamic route builds beside that route's page.
      entry: [
        'classroom/presentations/*/index.ts',
        'classroom/presentations/config/vite.config.ts',
        'pages/**/*.paths.ts'
      ],
      ignoreBinaries: ['agent-browser'],
      // The generated font sheet imports each face. The shell tasks site:lint and repo:style
      // invoke the two formatters by path, outside the site's module graph.
      ignoreDependencies: [
        ...Object.values(FACES).map(face => face.package),
        '@csstools/stylelint-formatter-github',
        '@fontsource/kalam',
        'oxfmt'
      ],
      oxlint: { config: ['.vitepress/config/.oxlintrc.json'] },
      'size-limit': { config: ['.vitepress/config/size-limit.ts'] },
      // Tailwind's plugin reads every sheet as a module, whereas `paint.css` and `coverage.css` are read off the disk.
      tailwind: false,
      stylelint: { config: ['.vitepress/config/stylelint.json'] },
      typescript: { config: ['.vitepress/tsconfig.json'] },
      vitest: { config: ['.vitepress/config/vitest.config.ts', '.vitepress/config/browser.ts'] }
    },
    // The kit's entries are the ones its manifest exports, and its own dependencies the machines it alone imports.
    kit: { tailwind: false },
    '../tests/site': {
      entry: ['**/*.test.ts', '**/*.spec.ts'],
      // `shared/drawing/letters.test.ts` reads `katex/dist/katex.css` through `createRequire().resolve`, which knip
      // does not follow.
      ignoreDependencies: ['katex'],
      vitest: false
    }
  }
})
