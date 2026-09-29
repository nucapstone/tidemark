import { defineConfig } from 'knip/config'

import { FACES } from './lib/shared/identity/faces.ts'

export default defineConfig({
  // Each face's package is imported by the sheet `lib/shared/identity/faces.ts` writes, which knip never reads.
  ignoreDependencies : ['oxlint', ...Object.values(FACES).map(face => face.package)],
  typescript         : { config: ['.vitepress/tsconfig.json'] },
  vitest             : { config: ['.vitepress/vitest.config.ts'] }
})
