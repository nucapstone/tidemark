import { globSync } from 'node:fs'
import path         from 'node:path'

import { type BrowserContext, test as base } from '@playwright/test'
import { APPEARANCE_KEY }                    from 'vitepress/dist/client/shared.js'

import { docsDir } from '../../../lib/shared/site/paths.ts'

/**
 * Lists every page the site build writes, by its path under the built site,
 * in order, leaving out the bundled assets.
 */
export const built = globSync('**/*.html', {
  cwd     : path.join(docsDir(import.meta.url), '.vitepress/dist'),
  exclude : ['assets/**']
}).toSorted()

/**
 * Extends Playwright's test with one browser context per worker, whose cache
 * each of the worker's pages shares, and which stores the project's scheme
 * where VitePress keeps the reader's choice.
 */
export const test = base.extend<object, { shared: BrowserContext }>({
  page: async ({ shared }, use) => {
    const page = await shared.newPage()
    await use(page)
    await page.close()
  },

  shared: [
    async ({ browser }, use, { project }) => {
      const { baseURL, colorScheme, contextOptions } = project.use
      const context = await browser.newContext({ ...contextOptions, baseURL, colorScheme })
      await context.addInitScript(
        ([key, chosen]) => localStorage.setItem(key, chosen), [APPEARANCE_KEY, String(colorScheme)] as const
      )
      await use(context)
      await context.close()
    },
    { scope: 'worker' }
  ]
})
