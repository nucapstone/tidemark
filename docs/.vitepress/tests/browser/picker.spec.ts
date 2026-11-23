import { type Page, expect } from '@playwright/test'
import { APPEARANCE_KEY }    from 'vitepress/dist/client/shared.js'

import { opened, test } from '../common/browser/fixtures.ts'
import { REPLAYABLE }   from '../common/reproduce/releases.ts'

/**
 * The narrowest width the release picker is checked at that sets the
 * walkthrough out as a desk, where the chip takes its list's 264 px, past the
 * 262 px the widest of `REPLAYABLE` sets, so the caret stands more than 10 px
 * after every pick's words.
 */
const DESK = 1280
/**
 * The widths the Reproduce overview's release picker is checked at: a phone,
 * a tablet, one beneath the layout's widest measure, and one past it.
 */
const WIDTHS = [390, 768, 1280, 1920] as const

/**
 * The boxes of the Reproduce overview's title card and each part of it, how
 * far the card's content edge, inside its border and padding, reaches past the
 * release chip's right edge, how far the chip's caret sits after its words and
 * before the chip's right edge, and whether the picker's caption sits beside
 * the chip rather than above it.
 *
 * Args:
 *   header: The title card.
 */
const framed = (header: Element) => {
  const style   = header.computedStyleMap()
  const width   = (property: string) => (style.get(property) as CSSUnitValue).value
  const edge    = header.getBoundingClientRect().right - width('border-right-width') - width('padding-right')
  const chip    = header.querySelector('.tm-menu-chip')!.getBoundingClientRect()
  const caption = header.querySelector('.tm-menu')!.parentElement!.firstElementChild!.getBoundingClientRect()
  const caret   = header.querySelector('.tm-menu-caret')!.getBoundingClientRect()
  return {
    beside : caption.right <= chip.left && caption.bottom > chip.top,
    boxes  : [header, ...header.children].map(part => part.getBoundingClientRect().toJSON() as object),
    caret  : caret.left - header.querySelector('.tm-menu-chip .tm-menu-name')!.getBoundingClientRect().right,
    end    : chip.right - caret.right,
    spare  : edge - chip.right
  }
}

/**
 * Lists `REPLAYABLE` on the Reproduce overview in place of the build's own
 * releases, opening the overview through the router from the Tasks page's
 * link, which a phone hides in the nav menu, so the page renders from the
 * listing rather than the build's markup. The listing reaches the page
 * through `window.__VP_SITE_DATA__`, the internal global VitePress's client
 * reads its site data from.
 *
 * Args:
 *   page  : The page the browser drives.
 *   width : The window's width in pixels.
 */
const listed = async (page: Page, width: number) => {
  await page.addInitScript(replayable => {
    let held: unknown
    Object.defineProperty(window, '__VP_SITE_DATA__', {
      configurable : true,
      get          : () => held,
      set          : (data: { themeConfig: object }) => {
        held = { ...data, themeConfig: { ...data.themeConfig, replayable } }
      }
    })
  }, REPLAYABLE)
  await opened(page, '/reproduce/tasks', width)
  await page.locator('a[href="/reproduce/"]').first().dispatchEvent('click')
  await page.waitForURL('**/reproduce/')
}

/**
 * How far the open release list's left and right edges stand from the chip's.
 */
const edged = () => {
  const chip  = document.querySelector('.tm-menu-chip')!.getBoundingClientRect()
  const panel = document.querySelector('.tm-menu-panel')!.getBoundingClientRect()
  return [panel.left - chip.left, panel.right - chip.right]
}

for (const [scheme, dark] of [['light', false], ['dark', true]] as const) {
  test(`the release chip shares both edges with its open list at 1920 px, in the ${scheme} scheme`,
    async ({ page }) => {
      await listed(page, 1920)
      await page.locator('.VPNavBarAppearance').getByRole('switch').setChecked(dark)
      const chip = page.locator('.tm-menu-chip')
      await REPLAYABLE.reduce(async (done, { tag }, row) => {
        await done
        await chip.click()
        await page.locator('.tm-menu-option').nth(row).click()
        await chip.click()
        await expect(chip).toHaveAttribute('aria-expanded', 'true')
        const [left, right] = await page.evaluate(edged)
        expect(left, `the list's left edge on the chip's after picking ${tag}`).toBeCloseTo(0, 1)
        expect(right, `the list's right edge on the chip's after picking ${tag}`).toBeCloseTo(0, 1)
        await page.keyboard.press('Escape')
        await expect(chip).toHaveAttribute('aria-expanded', 'false')
      }, Promise.resolve())
    })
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

/**
 * Whether the release chip sets its detail in its own ink exactly while it
 * shows its tint, which it takes while hovered or open, since whether a tap
 * leaves the chip hovered differs from one browser to the next.
 */
const matched = () => {
  const chip = document.querySelector('.tm-menu-chip')!
  const ink  = getComputedStyle(chip.querySelector('.tm-menu-detail')!).color === getComputedStyle(chip).color
  return ink === chip.matches(":hover, [data-state='open']")
}

for (const width of WIDTHS) {
  test(`picking each release moves nothing on the Reproduce overview's title card at ${width} px`, async ({ page }) => {
    await listed(page, width)
    await page.evaluate(async () => { await document.fonts.ready })
    const header = page.locator('[data-visual="walkthrough"] > div > header')
    const chip   = header.locator('.tm-menu-chip')
    await expect(header.locator('.tm-menu-option'), 'the releases listed').toHaveCount(REPLAYABLE.length)
    const before = await header.evaluate(framed)
    await REPLAYABLE.reduce(async (done, { tag }, row) => {
      await done
      await chip.click()
      await header.locator('.tm-menu-option').nth(row).click()
      await expect(chip).toHaveAttribute('aria-expanded', 'false')
      const { beside, boxes, caret, end, spare } = await header.evaluate(framed)
      expect(boxes, `the card and its parts after picking ${tag}`).toStrictEqual(before.boxes)
      expect(spare, `the chip inside the card's content edge after picking ${tag}`).toBeGreaterThanOrEqual(0)
      expect(end, `the caret at the chip's right edge after picking ${tag}`).toBeCloseTo(14, 1)
      expect(caret, `the caret's gap after the chip's words after picking ${tag}`).toBeGreaterThanOrEqual(10)
      expect(Math.abs(caret - 10) < 0.05, `the chip fit to its words after picking ${tag}`).toBe(width < DESK)
      expect(beside, `the caption beside the chip after picking ${tag}`).toBe(width >= 768)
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

for (const scheme of ['light', 'dark'] as const) {
  test(`the release chip keeps its detail in ink once tapped open and shut on a touch phone, in the ${scheme} scheme`,
    async ({ browser }, { project }) => {
      const context = await browser.newContext({
        baseURL     : project.use.baseURL,
        colorScheme : scheme,
        hasTouch    : true,
        isMobile    : true,
        viewport    : { height: 900, width: 390 }
      })
      await context.addInitScript(([key, chosen]) => localStorage.setItem(key, chosen), [APPEARANCE_KEY, scheme] as const)
      const page = await context.newPage()
      await opened(page, '/reproduce/', 390)
      const chip = page.locator('.tm-menu-chip')
      await chip.tap()
      await expect(chip).toHaveAttribute('aria-expanded', 'true')
      const open = await page.evaluate(inked)
      expect(open.detail, 'the chip tapped open').toBe(open.ink)
      await chip.tap()
      await expect(chip).toHaveAttribute('aria-expanded', 'false')
      await expect.poll(() => page.evaluate(matched), 'the tapped chip, its detail in ink while its tint shows')
        .toBe(true)
      await context.close()
    })
}

/**
 * Each listed row's height, how far its mark's middle sits from the row's,
 * how far its detail's top sits below its title's bottom, and how far the two
 * words' left edges stand apart.
 */
const rowed = () => [...document.querySelectorAll('.tm-menu-option')].map(row => {
  const box    = row.getBoundingClientRect()
  const mark   = row.querySelector('.tm-menu-mark')!.getBoundingClientRect()
  const title  = row.querySelector('.tm-menu-title')!.getBoundingClientRect()
  const detail = row.querySelector('.tm-menu-detail')!.getBoundingClientRect()
  return {
    below  : detail.top - title.bottom,
    height : box.height,
    indent : detail.left - title.left,
    middle : mark.top + mark.height / 2 - (box.top + box.height / 2)
  }
})

for (const width of WIDTHS) {
  test(`each listed release sets its mark beside its title over its detail at ${width} px`, async ({ page }) => {
    await listed(page, width)
    await page.locator('.tm-menu-chip').click()
    await expect(page.locator('.tm-menu-option'), 'the releases listed').toHaveCount(REPLAYABLE.length)
    const rows = await page.evaluate(rowed)
    rows.forEach(({ below, height, indent, middle }, row) => {
      const { tag } = REPLAYABLE[row]!
      expect(Math.abs(middle), `the mark centered on the row of ${tag}`).toBeLessThanOrEqual(1)
      expect(below, `the detail below the title of ${tag}`).toBeGreaterThanOrEqual(0)
      expect(indent, `the detail under the title's left edge of ${tag}`).toBeCloseTo(0, 1)
      expect(height, `the row of ${tag} at least 56 px tall`).toBeGreaterThanOrEqual(56)
    })
  })
}
