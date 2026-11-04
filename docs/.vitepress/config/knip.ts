import { defineConfig } from 'knip/config'

import { FACES } from '../lib/shared/identity/faces.ts'

export default defineConfig({
  workspaces: {
    '.': {
      // Each talk under `classroom/presentations/` is a page of its own that the package's Vite configuration builds,
      // and VitePress loads the file naming each page a dynamic route builds beside that route's page.
      entry              : [
        'classroom/presentations/*/index.ts', 'classroom/presentations/config/vite.config.ts', 'pages/**/*.paths.ts'
      ],
      // Each face's package is imported by the sheet `lib/shared/identity/faces.ts` writes, the formatter `site:lint`
      // hands Stylelint under GitHub Actions is named by its path, and `site:axe` imports the browser and the checker
      // in the script it hands Node, none of which knip reads.
      ignoreDependencies : [
        ...Object.values(FACES).map(face => face.package),
        '@axe-core/playwright', '@csstools/stylelint-formatter-github', 'playwright-core'
      ],
      oxlint             : { config: ['.vitepress/config/.oxlintrc.json'] },
      'size-limit'       : { config: ['.vitepress/config/size-limit.ts'] },
      stylelint          : { config: ['.vitepress/config/.stylelintrc.json'] },
      // Tailwind's plugin reads every sheet as a module, whereas `paint.css` and `coverage.css` are read off the disk.
      tailwind           : false,
      typescript         : { config: ['.vitepress/tsconfig.json'] },
      vitest             : { config: ['.vitepress/config/vitest.config.ts'] }
    },
    // The kit's entries are the ones its manifest exports, and its own dependencies the machines it alone imports.
    kit: { tailwind: false }
  }
})
