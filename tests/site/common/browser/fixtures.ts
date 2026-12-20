import { globSync } from 'node:fs'
import path from 'node:path'

import axe from 'axe-core'
import { APPEARANCE_KEY } from 'vitepress/dist/client/shared.js'
import { expect, inject, test as base, vi } from 'vitest'

import { READY } from '../../../../docs/.vitepress/lib/shared/site/constants.ts'
import { docsDir } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { connect } from './cdp.ts'
import { Page } from './page.ts'

export const built = globSync('**/*.html', {
  cwd: path.join(docsDir(import.meta.url), '.vitepress/dist'),
  exclude: ['assets/**']
}).toSorted()

if (!built.includes('index.html')) throw new Error('Build the site before running the browser checks')

export const test = base.extend<{ page: Page; scheme: string }>({
  scheme: async ({ task }, use) => {
    await use(task.file.projectName === 'dark' ? 'dark' : 'light')
  },
  page: async ({ scheme }, use) => {
    const connection = await connect(inject('site').socket)
    try {
      const page = new Page(connection.command)
      await page.command('Page.enable')
      await page.emulateMedia(scheme)
      await use(page)
    } finally {
      connection.close()
    }
  }
})

/** Set the stored preference before the first paint, and wait for late components and fonts. */
export async function opened(
  page: Page,
  address: string,
  width: number,
  options: {
    height?: number
    touch?: boolean
    scheme?: string
  } = {}
) {
  const { height = 900, touch = false, scheme } = options
  await page.setViewportSize({ height, width }, touch)
  if (touch) await page.command('Emulation.setTouchEmulationEnabled', { enabled: true })
  if (scheme) await page.emulateMedia(scheme)
  await page.addInitScript(key => {
    localStorage.setItem(key, matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  }, APPEARANCE_KEY)
  const url = new URL(address, inject('site').origin).href
  const { errorText } = await page.command<{ errorText?: string }>('Page.navigate', { url })
  if (errorText) throw new Error(`${url}: ${errorText}`)
  await vi.waitFor(
    async () => {
      if ((await page.locator(`html[${READY}]`).count()) === 0) throw new Error(`Page did not become ready at ${url}`)
    },
    { timeout: 15_000 }
  )
  await page.evaluate(async () => {
    await document.fonts.ready
  })
}

export async function switchScheme(page: Page, dark: boolean) {
  const toggle = page.locator('.VPNavBarAppearance [role="switch"]')
  if ((await toggle.attribute('aria-checked')) !== String(dark)) await toggle.click()
  await expect.poll(() => toggle.attribute('aria-checked')).toBe(String(dark))
  await expect.poll(page.locator('html.dark').count).toBe(Number(dark))
}

export async function audit(page: Page) {
  expect(await page.evaluate(() => window.frames.length), 'axe runs without frame testing').toBe(0)
  await page.script(axe.source)
  return page.script<axe.Result[]>('axe.run(document, { iframes: false }).then(r => r.violations)')
}
