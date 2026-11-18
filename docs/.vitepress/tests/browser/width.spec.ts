import { expect } from '@playwright/test'

import { READY }       from '../../lib/shared/site/constants.ts'
import { built, test } from '../common/browser/fixtures.ts'

const WIDTHS = [390, 768] as const

test('the install terminal on From a Fresh Clone holds each row inside its screen at 1280 px', async ({ page }) => {
  await page.setViewportSize({ height: 900, width: 1280 })
  await page.goto('/reproduce/clone')
  await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
  await page.evaluate(async () => { await document.fonts.ready })
  const screen = page.getByLabel('Terminal, showing a fresh install')
  await expect(screen).toContainText('7 Replay')
  const { inner, wide } = await screen.evaluate(element => ({
    inner : element.clientWidth,
    wide  : element.scrollWidth
  }))
  expect(wide, 'the setup script’s strip runs no wider than the terminal’s screen').toBeLessThanOrEqual(inner)
})

test('the install terminal in First Soundings’ window holds each row inside its screen at 1280 px', async ({ page }) => {
  await page.setViewportSize({ height: 900, width: 1280 })
  await page.goto('/')
  await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
  await page.evaluate(async () => { await document.fonts.ready })
  await page.locator('[data-sounding="rung"][href*="/reproduce/"]').focus()
  const screen = page.getByLabel('Terminal, showing a fresh install')
  await expect(screen).toContainText('7 Replay')
  const { inner, wide } = await screen.evaluate(element => ({
    inner : element.clientWidth,
    wide  : element.scrollWidth
  }))
  expect(wide, 'the setup script’s strip runs no wider than the terminal’s screen').toBeLessThanOrEqual(inner)
})

test('the install terminal on From a Fresh Clone holds its type at 14 px in a window narrower than 600 px', async ({ page }) => {
  await page.setViewportSize({ height: 900, width: 390 })
  await page.goto('/reproduce/clone')
  await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
  await expect(page.getByLabel('Terminal, showing a fresh install')).toHaveCSS('font-size', '14px')
})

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
