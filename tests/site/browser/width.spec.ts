import { type Page, expect } from '@playwright/test'

import { CLOSING }             from '../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { STARTING }            from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { built, opened, test } from '../common/browser/fixtures.ts'

/**
 * The furthest right the sidebar's edge reached, and whether the rule ever
 * marked the sidebar wiggling, as a page records them each frame.
 */
type Seen = { peak: number, wiggled: boolean }

const WIDTHS = [390, 768] as const
/**
 * The widths the Reproduce overview's walkthrough is checked at, one beneath
 * the layout's widest measure and one past it.
 */
const WIDE   = [1280, 1920] as const
/**
 * How an open step of the Reproduce overview splits its width at the 80rem
 * breakpoint, one pixel past it, and past the layout's widest measure: the
 * track checked, words or preview, and its size from the step's inner width.
 */
const SPLITS = [
  { size: () => 340, track: 0, what: 'words 340 px wide', width: 1280 },
  ...[1281, 1920].map(width => ({ size: (inner: number) => 0.33 * inner, track: 1, what: 'preview at 33%', width }))
] as const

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
 * Whether a line of the Reproduce overview's title card words crosses the
 * compass rose in the card's corner.
 *
 * Args:
 *   header: The title card.
 */
const crossesRose = (header: Element): boolean => {
  const rose  = header.querySelector(':scope > svg')!.getBoundingClientRect()
  const lines = document.createTreeWalker(header.querySelector(':scope > div')!, NodeFilter.SHOW_TEXT)
  const boxes = [] as DOMRect[]
  for (let text = lines.nextNode(); text; text = lines.nextNode()) {
    const range = document.createRange()
    range.selectNodeContents(text)
    boxes.push(...range.getClientRects())
  }
  return boxes.some(box => box.left < rose.right && box.right > rose.left
    && box.top < rose.bottom && box.bottom > rose.top)
}

/**
 * The colors the bar, the rule along the window's edge, and the sidebar
 * compute, the bar's as the gradient its left section takes.
 */
const painted = () => {
  const [bar, rule, sidebar] = ['.VPNavBar', '.tm-rule', '.VPSidebar']
    .map(selector => getComputedStyle(document.querySelector(selector)!))
  return { bar: bar!.backgroundImage, rule: rule!.backgroundColor, sidebar: sidebar!.backgroundColor }
}

/**
 * Records on the page's root, each frame from before the page loads, the
 * furthest right the sidebar's edge has reached and whether the rule has
 * marked the sidebar wiggling.
 */
const recording = () => {
  const seen = { peak: -Infinity, wiggled: false }
  const look = () => {
    const sidebar = document.querySelector('.VPSidebar')
    if (sidebar) seen.peak = Math.max(seen.peak, sidebar.getBoundingClientRect().right)
    seen.wiggled ||= document.querySelector('.tm-rule[data-wiggling]') !== null
    document.documentElement.dataset.seen = JSON.stringify(seen)
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

/**
 * What `recording` has seen on the page, the sidebar's peak rounded to a
 * pixel.
 */
const seenOn = async (page: Page): Promise<[boolean, number]> => {
  const { peak, wiggled } = JSON.parse((await page.locator('html').getAttribute('data-seen'))!) as Seen
  return [wiggled, Math.round(peak)]
}

for (const { floor, narrow, path, shown, where } of TERMINALS) {
  test(`the install terminal ${where} holds each row inside its screen at 1280 px`, async ({ page }) => {
    await opened(page, path, 1280)
    await page.evaluate(async () => { await document.fonts.ready })
    await shown(page)
    const screen = page.getByLabel('Terminal, showing a fresh install')
    await expect(screen).toContainText(CLOSING)
    const [inner, wide] = await screen.evaluate(element => [element.clientWidth, element.scrollWidth])
    expect(wide, 'the install terminal’s rows run no wider than its screen').toBeLessThanOrEqual(inner)
  })

  test(`the install terminal ${where} holds its type at 14 px in a window narrower than ${floor} px`, async ({ page }) => {
    await opened(page, path, narrow)
    await shown(page)
    await expect(page.getByLabel('Terminal, showing a fresh install')).toHaveCSS('font-size', '14px')
  })
}

for (const { size, track, what, width } of SPLITS) {
  test(`an open step of the Reproduce overview sets its ${what} at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/', width)
    const panel  = page.locator('[data-visual="walkthrough"] [role="region"] > div').first()
    const tracks = await panel.evaluate(grid => {
      const style = getComputedStyle(grid)
      return [...style.gridTemplateColumns.split(' '), style.columnGap].map(Number.parseFloat)
    })
    expect(tracks).toHaveLength(3)
    expect(tracks[track]).toBeCloseTo(size(tracks.reduce((sum, length) => sum + length)), 1)
    await expect(panel.locator('> div').first()).toHaveCSS('grid-template-columns', /^\d+(\.\d+)?px$/u)
  })
}

for (const width of WIDE) {
  test(`the Reproduce overview sets its footer in a 688 px column at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/', width)
    expect((await page.locator('.VPDocFooter').boundingBox())!.width).toBe(688)
  })

  test(`each open step of the Reproduce overview draws its preview to its foot at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/', width)
    const heads = page.locator('[data-visual="walkthrough"] [id*="-head-"]')
    for (const [at, head] of (await heads.all()).entries()) {
      await head.click()
      const panel = page.locator(`[data-visual="walkthrough"] [id$="-panel-${at}"]`)
      const frames = panel.locator('figure .overflow-hidden:has(> .vp-doc)')
      if (!await frames.count()) continue
      await expect(frames.locator('> .vp-doc > *').first()).toBeVisible()
      const sizes = await frames.evaluateAll(
        all => all.map(element => [element.getBoundingClientRect().height, element.firstElementChild!.getBoundingClientRect().height])
      )
      for (const [frame, shown] of sizes) {
        expect(frame, `step ${at}'s frame holds its widget whole`).toBeGreaterThanOrEqual(shown! - 1)
        expect(frame, `step ${at}'s frame leaves no blank below its widget`).toBeLessThanOrEqual(shown! + 1)
      }
    }
  })

  test(`every other page of the section keeps its On This Page column at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/clone', width)
    await expect(page.locator('.VPDoc .aside')).toBeVisible()
  })
}

for (const width of [...WIDTHS, ...WIDE]) {
  test(`the Reproduce overview opens on its walkthrough across the whole window at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const walk    = (await page.locator('[data-visual="walkthrough"]').boundingBox())!
      const crossed = await page.locator('[data-visual="walkthrough"] > div > header').evaluate(crossesRose)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(STARTING)
      await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
      expect(crossed, 'the title words stand clear of the rose').toBe(false)
      expect([walk.x, walk.x + walk.width]).toStrictEqual([0, width])
    })

  test(`the Reproduce overview’s title card and every step card share two edges at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const cards = page.locator(
        '[data-visual="walkthrough"] > div > header, [data-visual="walkthrough"] > div > ol > li > div'
      )
      const edges = await cards.evaluateAll(boxes => boxes.map(box => {
        const { left, right } = box.getBoundingClientRect()
        return `${left} ${right}`
      }))
      expect(edges.length, 'the title card and the step cards').toBe(7)
      expect(new Set(edges).size, 'every card stands between the same two edges').toBe(1)
    })

  test(`the Reproduce overview ends on its walkthrough, laid with its cards on the page’s own ground, at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const parts = page.locator('[data-visual="walkthrough"]')
        .locator(':scope, :scope > div, :scope > div > *, :scope > div > ol > *, :scope > div > ol > * > div')
      const ground = async (dark: boolean) => {
        await page.evaluate(on => document.documentElement.classList.toggle('dark', on), dark)
        return new Set(await parts.evaluateAll(all => all.map(one => getComputedStyle(one).backgroundColor)))
      }
      const light = await ground(false)
      expect([light, await ground(true)],'the walkthrough and its cards lay no ground of their own')
        .toStrictEqual([new Set(['rgba(0, 0, 0, 0)']), new Set(['rgba(0, 0, 0, 0)'])])
      await expect(page.locator('main > .vp-doc > div > [data-visual] ~ *')).toHaveCount(0)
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

for (const width of WIDTHS) {
  test(`the Reproduce overview keeps the theme’s Menu for its sidebar and no On This Page at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const sidebar = page.locator('.VPSidebar')
      await expect(page.getByRole('button', { name: 'Show sidebar' })).toBeHidden()
      await expect(page.getByRole('button', { name: 'On This Page' })).toHaveCount(0)
      await expect(sidebar).not.toBeInViewport()
      await page.locator('.VPLocalNav').getByRole('button', { name: 'Menu' }).click()
      await expect(sidebar).toBeInViewport({ ratio: 1 })
    })
}

for (const width of WIDE) {
  test(`the rule along the Reproduce overview’s edge brings its sidebar over and takes it away at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      const sidebar = page.locator('.VPSidebar')
      const shows   = page.getByRole('button', { name: 'Show sidebar' })
      const hides   = page.getByRole('button', { name: 'Hide sidebar' })
      const nav     = page.locator('#VPSidebarNav')
      await expect(sidebar).toBeHidden()
      await page.keyboard.press('Tab')
      await expect(shows).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(sidebar).toBeInViewport({ ratio: 1 })
      await expect(nav).toBeFocused()
      await expect(sidebar.getByRole('link', { name: 'From a Fresh Clone' })).toBeVisible()
      await expect(sidebar.locator('.is-active')).toHaveText('Overview')
      await hides.click()
      await expect(sidebar).toBeHidden()
      await expect(shows).toBeFocused()
      await page.keyboard.press('Space')
      await nav.press('Escape')
      await expect(sidebar).toBeHidden()
      await expect(shows).toBeFocused()
      await shows.click()
      await page.mouse.click(width / 2, (await page.locator('[data-visual="walkthrough"]').boundingBox())!.y + 8)
      await expect(sidebar).toBeHidden()
    })

  for (const [scheme, dark] of [['light', false], ['dark', true]] as const) {
    test(`the rule and the bar’s left section take the sidebar’s color in the ${scheme} scheme at ${width} px`,
      async ({ page }) => {
        await opened(page, '/reproduce/', width)
        await page.locator('.VPNavBarAppearance').getByRole('switch').setChecked(dark)
        await expect(page.locator('html.dark')).toHaveCount(Number(dark))
        const { bar, rule, sidebar } = await page.evaluate(painted)
        expect(rule).toBe(sidebar)
        expect(bar).toContain(`linear-gradient(to right, ${sidebar} `)
      })
  }

  test(`the Reproduce overview’s sidebar peeks out 32 px once on arrival at ${width} px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(recording)
    await opened(page, '/reproduce/', width)
    const rule = page.getByRole('button', { name: 'Show sidebar' })
    await expect(rule).toHaveAttribute('data-wiggling')
    await expect(rule).not.toHaveAttribute('data-wiggling')
    await expect(page.locator('.VPSidebar')).toBeHidden()
    expect(await seenOn(page)).toStrictEqual([true, 32])
  })

  test(`the Reproduce overview’s sidebar stays still on arrival under reduced motion at ${width} px`,
    async ({ page }) => {
      await page.addInitScript(recording)
      await opened(page, '/reproduce/', width)
      await expect(page.getByRole('button', { name: 'Show sidebar' })).toHaveAttribute('data-settled')
      await page.evaluate(() => new Promise(requestAnimationFrame))
      expect(await seenOn(page)).toStrictEqual([false, 0])
    })
}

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
