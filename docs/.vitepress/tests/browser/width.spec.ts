import { type Page, expect } from '@playwright/test'

import { READY, STARTING } from '../../lib/shared/site/constants.ts'
import { built, test }     from '../common/browser/fixtures.ts'

const WIDTHS = [390, 768] as const
/**
 * The widths the Reproduce overview's walkthrough is checked at, one beneath
 * the layout's widest measure and one past it.
 */
const WIDE   = [1280, 1920] as const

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

/**
 * Opens the page at `path` in a window `width` pixels wide, once every
 * component the page loads late has rendered.
 *
 * Args:
 *   page  : The page the browser drives.
 *   path  : Where the page sits on the site.
 *   width : The window's width in pixels.
 */
const opened = async (page: Page, path: string, width: number) => {
  await page.setViewportSize({ height: 900, width })
  await page.goto(path)
  await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
}

for (const { floor, narrow, path, shown, where } of TERMINALS) {
  test(`the install terminal ${where} holds each row inside its screen at 1280 px`, async ({ page }) => {
    await opened(page, path, 1280)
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
    await opened(page, path, narrow)
    await shown(page)
    await expect(page.getByLabel('Terminal, showing a fresh install')).toHaveCSS('font-size', '14px')
  })
}

for (const width of WIDE) {
  test(`the Reproduce overview opens on its walkthrough across the whole window at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const walk = (await page.locator('[data-visual="walkthrough"]').boundingBox())!
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(STARTING)
      await expect(page.locator('.VPSidebar')).toBeHidden()
      await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
      expect([walk.x, walk.x + walk.width]).toStrictEqual([0, width])
    })

  test(`an open step of the Reproduce overview sets its words 340 px wide in one column at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const panel = page.locator('[data-visual="walkthrough"] [role="region"] > div').first()
      const words = panel.locator('> div').first()
      await expect(panel).toHaveCSS('grid-template-columns', /^340px \d+(\.\d+)?px$/u)
      await expect(words).toHaveCSS('grid-template-columns', /^\d+(\.\d+)?px$/u)
    })

  test(`every other page of the section keeps its On This Page column at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/clone', width)
    await expect(page.locator('.VPDoc .aside')).toBeVisible()
  })
}

for (const width of [...WIDTHS, ...WIDE]) {
  test(`the Reproduce overview’s title card and every step card share two edges at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const cards = page.locator('[data-visual="walkthrough"] > div > :is(header, ol > li > div)')
      const edges = await cards.evaluateAll(boxes => boxes.map(box => {
        const { left, right } = box.getBoundingClientRect()
        return `${left} ${right}`
      }))
      expect(new Set(edges).size, 'every card stands between the same two edges').toBe(1)
    })

  test(`the Reproduce overview’s line of soundings runs through every buoy’s center at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const folds           = page.locator('[data-visual="walkthrough"] > :not([hidden]) > ol')
      const { buoys, line } = await folds.evaluate(list => ({
        buoys : [...list.querySelectorAll(':scope > li > span > svg')].map(buoy => {
          const { left, width: wide } = buoy.getBoundingClientRect()
          return left + wide / 2
        }),
        line  : list.getBoundingClientRect().left
              + CSSNumericValue.parse(getComputedStyle(list, '::before').left).to('px').value
      }))
      expect(buoys.every(center => Math.abs(center - line) < 1), `each buoy centers on the line at ${line}`)
        .toBe(true)
    })
}

test('the Reproduce overview opens with no sidebar or On This Page in a narrow window', async ({ page }) => {
  await opened(page, '/reproduce/', WIDTHS[0])
  await expect(page.locator('.VPSidebar')).toBeHidden()
  await expect(page.getByRole('button', { name: 'On This Page' })).toHaveCount(0)
})

for (const name of built) {
  for (const width of WIDTHS) {
    test(`${name} at ${width} px`, async ({ page }) => {
      await opened(page, `/${name}`, width)
      await page.evaluate(async () => { await document.fonts.ready })
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(wide, 'the page runs no wider than the viewport').toBeLessThanOrEqual(width)
    })
  }
}
