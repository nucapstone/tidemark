import { globSync } from 'node:fs'
import path         from 'node:path'

import { type BrowserContext, type Page, test as base } from '@playwright/test'
import { APPEARANCE_KEY }                               from 'vitepress/dist/client/shared.js'

import { READY }   from '../../../../docs/.vitepress/lib/shared/site/constants.ts'
import { docsDir } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

const DEFAULT_VIEWPORT = { height: 720, width: 1280 } as const

/**
 * Lists every page the site build writes, by its path under the built site,
 * in order, leaving out the bundled assets.
 */
export const built = globSync('**/*.html', {
  cwd     : path.join(docsDir(import.meta.url), '.vitepress/dist'),
  exclude : ['assets/**']
}).toSorted()

/**
 * Opens the page at `address` in a window `width` pixels wide, once every
 * component the page loads late has rendered.
 *
 * Args:
 *   page    : The page the browser drives.
 *   address : Where the page sits on the site.
 *   width   : The window's width in pixels.
 */
export const opened = async (page: Page, address: string, width: number) => {
  await page.setViewportSize({ height: 900, width })
  await page.goto(address)
  await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
}

/**
 * Extends Playwright's test with one browser context per worker, whose cache
 * each of the worker's pages shares, and which stores the project's scheme
 * where VitePress keeps the reader's choice, beside a worker-scoped tab
 * reused across stateless checks and reset to Playwright's default viewport
 * before each test.
 */
export const test = base.extend<{ tab: Page }, { shared: BrowserContext, workerTab: Page }>({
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
  ],

  tab: async ({ workerTab }, use) => {
    const size = workerTab.viewportSize()
    if (size?.width !== DEFAULT_VIEWPORT.width || size?.height !== DEFAULT_VIEWPORT.height) {
      await workerTab.setViewportSize(DEFAULT_VIEWPORT)
    }
    await use(workerTab)
  },

  workerTab: [
    async ({ shared }, use) => {
      const page = await shared.newPage()
      await use(page)
      await page.close()
    },
    { scope: 'worker' }
  ]
})
