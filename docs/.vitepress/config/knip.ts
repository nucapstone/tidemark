import { defineConfig } from 'knip/config'

import { FACES } from '../lib/shared/identity/faces.ts'

export default defineConfig({
  // Each talk under `classroom/presentations/` is a page of its own that the package's Vite configuration builds,
  // and VitePress loads the file naming each page a dynamic route builds beside that route's page.
  entry              : [
    'classroom/presentations/*/index.ts', 'classroom/presentations/config/vite.config.ts', 'pages/**/*.paths.ts'
  ],
  // Each face's package is imported by the sheet `lib/shared/identity/faces.ts` writes, and the formatter
  // `site:lint` hands Stylelint under GitHub Actions is named by its path, neither of which knip reads.
  ignoreDependencies : [...Object.values(FACES).map(face => face.package), '@csstools/stylelint-formatter-github'],
  oxlint             : { config: ['.vitepress/config/.oxlintrc.json'] },
  'size-limit'       : { config: ['.vitepress/config/size-limit.ts'] },
  stylelint          : { config: ['.vitepress/config/.stylelintrc.json'] },
  // Tailwind's plugin reads every sheet as a module, whereas `paint.css` and `coverage.css` are read off the disk.
  tailwind           : false,
  typescript         : { config: ['.vitepress/tsconfig.json'] },
  vitest             : { config: ['.vitepress/config/vitest.config.ts'] }
})
