import { expect } from 'vitest'

import type { Page } from '../common/browser/page.ts'

import { CLOSING } from '../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { checkWalkthrough } from '../common/reproduce/walkthrough.ts'
import { built, opened, switchScheme, test } from '../common/browser/fixtures.ts'

type Seen = { peak: number; wiggled: boolean }

const WIDTHS = [390, 768] as const
const SPLITS = [
  { size: () => 340, track: 0, what: 'words 340 px wide', width: 1280 },
  { size: (inner: number) => 0.33 * inner, track: 1, what: 'preview at 33%', width: 1281 },
  { size: (inner: number) => 0.33 * inner, track: 1, what: 'preview at 33%', width: 1920 }
] as const
const WIDE = [
  { splits: [SPLITS[0], SPLITS[1]], width: 1280 },
  { splits: [SPLITS[2]], width: 1920 }
] as const

const checkAside = async (page: Page) => {
  await expect.poll(page.locator('.VPDoc .aside').visible).toBe(true)
  await page.setViewportSize({ height: 900, width: 1920 })
  await expect.poll(page.locator('.VPDoc .aside').visible).toBe(true)
}

const outlines = () =>
  [...document.querySelectorAll('button')].filter(
    button =>
      button.checkVisibility({ visibilityProperty: true }) &&
      /on this page/iu.test(button.ariaLabel ?? button.textContent)
  ).length

const TERMINALS = [
  {
    extra: checkAside,
    floor: 600,
    narrow: 390,
    path: '/reproduce/clone',
    shown: async () => {},
    where: 'on From a Fresh Clone'
  },
  {
    extra: async () => {},
    floor: 460,
    narrow: 1024,
    path: '/',
    shown: (page: Page) =>
      page.locator('[data-sounding="rung"][href*="/reproduce/"]').evaluate(node => {
        node.focus()
      }),
    where: 'in First Soundings’ window'
  }
] as const

/** Computed colors of the nav bar gradient, edge rule, and sidebar. */
const painted = () => {
  const [bar, rule, sidebar] = ['.VPNavBar', '.tm-rule', '.VPSidebar'].map(selector =>
    getComputedStyle(document.querySelector(selector)!)
  )
  return { bar: bar!.backgroundImage, rule: rule!.backgroundColor, sidebar: sidebar!.backgroundColor }
}

/** Records on `html[data-seen]` the sidebar's rightmost edge and wiggle flag each frame. */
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

const seenOn = async (page: Page): Promise<[boolean, number]> => {
  const { peak, wiggled } = JSON.parse((await page.locator('html').attribute('data-seen'))!) as Seen
  return [wiggled, Math.round(peak)]
}

/** Checks the open step track split of the Reproduce overview at `split.width`. */
const checkSplit = async (page: Page, { size, track, what, width }: (typeof SPLITS)[number]) => {
  await page.setViewportSize({ height: 900, width })
  const panel = page.locator('[data-visual="walkthrough"] [role="region"] > div')
  const tracks = await panel.evaluate(grid => {
    const style = getComputedStyle(grid)
    return [...style.gridTemplateColumns.split(' '), style.columnGap].map(Number.parseFloat)
  })
  expect(tracks).toHaveLength(3)
  expect(tracks[track], `${what} at ${width} px`).toBeCloseTo(size(tracks.reduce((sum, length) => sum + length)), 1)
  await expect
    .poll(() => panel.evaluate(grid => getComputedStyle(grid.firstElementChild!).gridTemplateColumns))
    .toMatch(/^\d+(\.\d+)?px$/u)
}

/** Checks that the edge rule opens and closes the Reproduce sidebar by keyboard and pointer. */
const checkWideChrome = async (page: Page, width: number) => {
  const sidebar = page.locator('.VPSidebar')
  const shows = page.locator('button[aria-label="Show sidebar"]')
  const hides = page.locator('button[aria-label="Hide sidebar"]')
  const nav = page.locator('#VPSidebarNav')
  await expect.poll(sidebar.visible).toBe(false)
  await page.press('Tab')
  await expect.poll(shows.focused).toBe(true)
  await page.press('Enter')
  await expect.poll(sidebar.intersection).toBe(1)
  await expect.poll(nav.focused).toBe(true)
  await expect
    .poll(() =>
      sidebar.evaluate(node =>
        [...node.querySelectorAll('a')].some(
          link => link.textContent.trim() === 'From a Fresh Clone' && link.checkVisibility({ visibilityProperty: true })
        )
      )
    )
    .toBe(true)
  await expect.poll(page.locator('.VPSidebar .is-active').text).toBe('Overview')
  await hides.click()
  await expect.poll(sidebar.visible).toBe(false)
  await expect.poll(shows.focused).toBe(true)
  await page.press('Space')
  await expect.poll(sidebar.intersection).toBe(1)
  await expect.poll(nav.focused).toBe(true)
  await page.press('Escape')
  await expect.poll(sidebar.visible).toBe(false)
  await expect.poll(shows.focused).toBe(true)
  await shows.click()
  await expect.poll(sidebar.intersection).toBe(1)
  await expect.poll(nav.focused).toBe(true)
  await page.evaluate(() => new Promise(requestAnimationFrame))
  await page.clickAt({ x: width / 2, y: (await page.locator('[data-visual="walkthrough"]').boundingBox()).y + 8 })
  await expect.poll(sidebar.visible).toBe(false)
}

const checkScheme = async (page: Page, dark: boolean) => {
  await switchScheme(page, dark)
  const { bar, rule, sidebar } = await page.evaluate(painted)
  expect(rule).toBe(sidebar)
  expect(bar).toContain(`linear-gradient(to right, ${sidebar} `)
}

for (const { extra, floor, narrow, path, shown, where } of TERMINALS) {
  test(`the install terminal ${where} holds its rows at 1280 px and its 14 px type below ${floor} px`, async ({
    page
  }) => {
    await opened(page, path, 1280)
    await shown(page)
    const screen = page.locator('[aria-label="Terminal, showing a fresh install"]')
    await expect.poll(screen.text).toContain(CLOSING)
    const [inner, wide] = await screen.evaluate(element => [element.clientWidth, element.scrollWidth])
    expect(wide, 'the install terminal’s rows run no wider than its screen').toBeLessThanOrEqual(inner)
    await extra(page)
    await page.setViewportSize({ height: 900, width: narrow })
    await shown(page)
    await expect.poll(() => screen.css('font-size')).toBe('14px')
  })
}

test('the table promises’ rule of ticks keeps both turns inside its column at 390 and 768 px', async ({ page }) => {
  await opened(page, '/methods/graph', 390)
  const rule = page.locator('[role="group"][aria-label="The step the card shows"]')
  expect(await rule.evaluate(row => row.scrollWidth - row.clientWidth), 'the rule runs past its column at 390 px').toBe(
    0
  )
  await page.setViewportSize({ height: 900, width: 768 })
  expect(await rule.evaluate(row => row.scrollWidth - row.clientWidth), 'the rule runs past its column at 768 px').toBe(
    0
  )
})

for (const width of WIDTHS) {
  test(`the Reproduce overview lays out its walkthrough and Menu sidebar at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/', width)
    await checkWalkthrough(page, width)
    const sidebar = page.locator('.VPSidebar')
    await expect.poll(page.locator('button[aria-label="Show sidebar"]').visible).toBe(false)
    expect(await page.evaluate(outlines)).toBe(0)
    await expect.poll(sidebar.intersection).toBe(0)
    const menu = page.locator('.VPLocalNav button.menu')
    expect(await menu.text()).toBe('Menu')
    await menu.click()
    await expect.poll(sidebar.intersection).toBe(1)
  })
}

for (const { splits, width } of WIDE) {
  test(`the Reproduce overview lays out its walkthrough, splits, footer, and edge rule at ${width} px`, async ({
    page
  }) => {
    await opened(page, '/reproduce/', width)
    await checkWalkthrough(page, width)
    expect((await page.locator('.VPDocFooter').boundingBox()).width).toBe(688)
    await splits.reduce<Promise<void>>(async (done, split) => {
      await done
      await checkSplit(page, split)
    }, Promise.resolve())
    await page.setViewportSize({ height: 900, width })
    await checkWideChrome(page, width)
    await checkScheme(page, false)
    await checkScheme(page, true)
  })

  test(`the Reproduce overview’s sidebar peeks out 32 px once on arrival at ${width} px`, async ({ page, scheme }) => {
    await page.emulateMedia(scheme, 'no-preference')
    await page.addInitScript(recording)
    await opened(page, '/reproduce/', width)
    const rule = page.locator('button[aria-label="Show sidebar"]')
    await expect.poll(() => rule.attribute('data-wiggling')).not.toBeNull()
    await expect.poll(() => rule.attribute('data-wiggling')).toBeNull()
    await expect.poll(page.locator('.VPSidebar').visible).toBe(false)
    expect(await seenOn(page)).toStrictEqual([true, 32])
  })

  test(`the Reproduce overview’s sidebar stays still on arrival under reduced motion at ${width} px`, async ({
    page
  }) => {
    await page.addInitScript(recording)
    await opened(page, '/reproduce/', width)
    await expect.poll(page.locator('button[aria-label="Show sidebar"][data-settled]').count).toBe(1)
    await page.evaluate(() => new Promise(requestAnimationFrame))
    expect(await seenOn(page)).toStrictEqual([false, 0])
  })
}

for (const name of built) {
  test.concurrent(`${name} at 390 and 768 px`, async ({ expect: check, page }) => {
    await opened(page, `/${name}`, 390)
    check(
      await page.evaluate(() => document.documentElement.scrollWidth),
      'the page runs no wider than 390 px'
    ).toBeLessThanOrEqual(390)
    await page.setViewportSize({ height: 900, width: 768 })
    check(
      await page.evaluate(() => document.documentElement.scrollWidth),
      'the page runs no wider than 768 px'
    ).toBeLessThanOrEqual(768)
  })
}
