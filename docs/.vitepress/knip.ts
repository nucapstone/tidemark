import { defineConfig } from 'knip/config'

import faces from './lib/shared/faces.json' with { type: 'json' }

export default defineConfig({
  // Each face's package is imported by the sheet `lib/shared/faces.ts` writes, which knip never reads.
  ignoreDependencies : ['oxlint', ...Object.values(faces).map(face => face.package)],
  typescript         : { config: ['.vitepress/tsconfig.json'] },
  vitest             : { config: ['.vitepress/vitest.config.ts'] }
})
