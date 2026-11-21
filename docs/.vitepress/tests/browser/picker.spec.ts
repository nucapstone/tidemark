import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

/**
 * The widths the Reproduce overview's release picker is checked at: a phone,
 * a tablet, one beneath the layout's widest measure, and one past it.
 */
const WIDTHS = [390, 768, 1280, 1920] as const

/**
 * The boxes of the Reproduce overview's title card and each part of it, and
 * how far the card's content edge, inside its border and padding, reaches
 * past the release chip's right edge.
 *
 * Args:
 *   header: The title card.
 */
const framed = (header: Element) => {
  const style = header.computedStyleMap()
  const width = (property: string) => (style.get(property) as CSSUnitValue).value
  const edge  = header.getBoundingClientRect().right - width('border-right-width') - width('padding-right')
  return {
    boxes : [header, ...header.children].map(part => part.getBoundingClientRect().toJSON() as object),
    spare : edge - header.querySelector('.tm-menu-chip')!.getBoundingClientRect().right
  }
}

/**
 * The colors the release chip's detail, the chip's own ink, and every row's
 * detail compute.
 */
const inked = () => {
  const chip = document.querySelector('.tm-menu-chip')!
  return {
    detail : getComputedStyle(chip.querySelector('.tm-menu-detail')!).color,
    ink    : getComputedStyle(chip).color,
    rows   : [...document.querySelectorAll('.tm-menu-option .tm-menu-detail')].map(row => getComputedStyle(row).color)
  }
}

for (const width of WIDTHS) {
  test(`picking each release moves nothing on the Reproduce overview's title card at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/', width)
    await page.evaluate(async () => { await document.fonts.ready })
    const header = page.locator('[data-visual="walkthrough"] > div > header')
    const chip   = header.locator('.tm-menu-chip')
    const before = await header.evaluate(framed)
    const rows   = await header.locator('.tm-menu-option').count()
    expect(rows, 'the releases listed').toBeGreaterThan(0)
    await Array.from({ length: rows }, (_, row) => row).reduce(async (done, row) => {
      await done
      await chip.click()
      await header.locator('.tm-menu-option').nth(row).click()
      await expect(chip).toHaveAttribute('aria-expanded', 'false')
      const { boxes, spare } = await header.evaluate(framed)
      expect(boxes, `the card and its parts after pick ${row + 1}`).toStrictEqual(before.boxes)
      expect(spare, `the chip inside the card's content edge after pick ${row + 1}`).toBeGreaterThanOrEqual(0)
    }, Promise.resolve())
  })
}

for (const [scheme, dark] of [['light', false], ['dark', true]] as const) {
  test(`the release chip sets its detail in ink while hovered or open, each row keeping its own, in the ${scheme} scheme`,
    async ({ page }) => {
      await opened(page, '/reproduce/', 1280)
      await page.locator('.VPNavBarAppearance').getByRole('switch').setChecked(dark)
      const chip   = page.locator('.tm-menu-chip')
      const closed = await page.evaluate(inked)
      await chip.hover()
      const hovered = await page.evaluate(inked)
      await chip.click()
      await page.locator('.tm-menu-option').first().hover()
      const open = await page.evaluate(inked)
      expect(closed.detail, 'the closed chip keeps its detail muted').not.toBe(closed.ink)
      expect([hovered.detail, open.detail], 'the hovered and the open chip').toStrictEqual([hovered.ink, open.ink])
      expect(new Set(open.rows), 'each row keeps the muted detail').toStrictEqual(new Set([closed.detail]))
    })
}
