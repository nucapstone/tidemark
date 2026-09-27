import { defineConfig } from 'knip/config'

export default defineConfig({
  // The faces' packages are imported by the sheet `lib/shared/faces.ts` writes, which knip never reads.
  ignoreDependencies : ['oxlint', /^@fontsource(?:-variable)?\//u],
  typescript         : { config: ['.vitepress/tsconfig.json'] },
  vitest             : { config: ['.vitepress/vitest.config.ts'] }
})
