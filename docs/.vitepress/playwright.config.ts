import { defineConfig } from '@playwright/test'

import { SCHEMES }            from './lib/shared/palette.ts'
import { cacheDir }           from './lib/shared/site/paths.ts'
import { BASE, HEAD, WIDTHS } from './tests/browser/sites.ts'

export default defineConfig({
  forbidOnly    : true,
  fullyParallel : true,
  outputDir     : cacheDir(import.meta.url, 'playwright/results'),
  reporter      : process.env.GITHUB_ACTIONS ? [['github'], ['list']] : 'list',
  testDir       : 'tests/browser',
  webServer     : [BASE, HEAD].map(site => site.server),

  // Chromium's GPU process exits where its own sandbox cannot start inside a sandboxed shell's.
  use: { launchOptions: { args: ['--in-process-gpu'] } },

  projects: SCHEMES.flatMap(scheme => WIDTHS.map(width => ({
    name : `${scheme} ${width}`,
    use  : { colorScheme: scheme, reducedMotion: 'reduce', viewport: { height: 900, width } }
  })))
})
