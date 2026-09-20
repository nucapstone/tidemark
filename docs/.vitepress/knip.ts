import { defineConfig } from 'knip/config'

export default defineConfig({
  ignoreDependencies : ['oxlint', 'vue-tsc'],
  typescript         : { config: ['.vitepress/tsconfig.json'] },
  vitest             : { config: ['.vitepress/vitest.config.ts'] }
})
