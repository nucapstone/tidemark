import { defineConfig } from 'knip/config'

import { FACES } from '../lib/shared/identity/faces.ts'

export default defineConfig({
  workspaces: {
    '.': {
      // Each talk under `classroom/presentations/` is a page of its own that the package's Vite configuration builds,
      // and VitePress loads the file naming each page a dynamic route builds beside that route's page.
      entry              : [
        'docs/classroom/presentations/*/index.ts', 'docs/classroom/presentations/config/vite.config.ts',
        'docs/pages/**/*.paths.ts'
      ],
      // Each face's package is imported by the sheet `lib/shared/identity/faces.ts` writes, the formatter `site:lint`
      // hands Stylelint under GitHub Actions is named by its path, neither of which knip reads.
      ignoreDependencies : [
        ...Object.values(FACES).map(face => face.package), '@csstools/stylelint-formatter-github'
      ],
      oxlint             : { config: ['docs/.vitepress/config/.oxlintrc.json'] },
      playwright         : { config: ['docs/.vitepress/config/playwright.config.ts'] },
      'size-limit'       : { config: ['docs/.vitepress/config/size-limit.ts'] },
      // Tailwind's plugin reads every sheet as a module, whereas `paint.css` and `coverage.css` are read off the disk.
      tailwind           : false,
      typescript         : { config: ['docs/.vitepress/tsconfig.json'] },
      vitest             : { config: ['docs/.vitepress/config/vitest.config.ts'] }
    },
    // The kit's entries are the ones its manifest exports, and its own dependencies the machines it alone imports.
    'docs/kit': { tailwind: false }
  }
})
