import { defineConfig } from 'knip/config'

import { FACES } from './lib/shared/identity/faces.ts'

export default defineConfig({
  // Each face's package is imported by the sheet `lib/shared/identity/faces.ts` writes, and the formatter
  // `site:lint` hands Stylelint under GitHub Actions is named by its path, neither of which knip reads.
  ignoreDependencies : [...Object.values(FACES).map(face => face.package), '@csstools/stylelint-formatter-github'],
  oxlint             : { config: ['.vitepress/.oxlintrc.json'] },
  playwright         : { config: ['.vitepress/playwright.config.ts'] },
  stylelint          : { config: ['.vitepress/.stylelintrc.json'] },
  // Tailwind's plugin reads every sheet as a module, whereas `paint.css` and `coverage.css` are read off the disk.
  tailwind           : false,
  typescript         : { config: ['.vitepress/tsconfig.json'] },
  vitest             : { config: ['.vitepress/vitest.config.ts'] }
})
