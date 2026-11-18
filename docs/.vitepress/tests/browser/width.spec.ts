import { type Page, expect } from '@playwright/test'

import { READY }       from '../../lib/shared/site/constants.ts'
import { built, test } from '../common/browser/fixtures.ts'

const WIDTHS = [390, 768] as const

/**
 * Each page the install terminal stands on, the window width below which its
 * type holds at 14 px, a viewport setting its window narrower than that, and
 * how a reader shows it, focusing First Soundings' link where the page hides
 * it.
 */
const TERMINALS = [
  {
    floor  : 600,
    narrow : 390,
    path   : '/reproduce/clone',
    shown  : async () => {},
    where  : 'on From a Fresh Clone'
  },
  {
    floor  : 460,
    narrow : 1024,
    path   : '/',
    shown  : (page: Page) => page.locator('[data-sounding="rung"][href*="/reproduce/"]').focus(),
    where  : 'in First Soundings’ window'
  }
] as const

for (const { floor, narrow, path, shown, where } of TERMINALS) {
  test(`the install terminal ${where} holds each row inside its screen at 1280 px`, async ({ page }) => {
    await page.setViewportSize({ height: 900, width: 1280 })
    await page.goto(path)
    await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
    await page.evaluate(async () => { await document.fonts.ready })
    await shown(page)
    const screen = page.getByLabel('Terminal, showing a fresh install')
    await expect(screen).toContainText('7 Replay')
    const { inner, wide } = await screen.evaluate(element => ({
      inner : element.clientWidth,
      wide  : element.scrollWidth
    }))
    expect(wide, 'the setup script’s strip runs no wider than the terminal’s screen').toBeLessThanOrEqual(inner)
  })

  test(`the install terminal ${where} holds its type at 14 px in a window narrower than ${floor} px`, async ({ page }) => {
    await page.setViewportSize({ height: 900, width: narrow })
    await page.goto(path)
    await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
    await shown(page)
    await expect(page.getByLabel('Terminal, showing a fresh install')).toHaveCSS('font-size', '14px')
  })
}

for (const name of built) {
  for (const width of WIDTHS) {
    test(`${name} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ height: 900, width })
      await page.goto(`/${name}`)
      await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
      await page.evaluate(async () => { await document.fonts.ready })
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(wide, 'the page runs no wider than the viewport').toBeLessThanOrEqual(width)
    })
  }
}
