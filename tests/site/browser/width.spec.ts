import { type Page, expect } from '@playwright/test'

import { CLOSING }             from '../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { STARTING }            from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { built, opened, test } from '../common/browser/fixtures.ts'

type Seen = { peak: number, wiggled: boolean }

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

const TERMINALS = [
  {
    extra: async (page: Page) => {
      await expect(page.locator('.VPDoc .aside')).toBeVisible()
      await page.setViewportSize({ height: 900, width: 1920 })
      await expect(page.locator('.VPDoc .aside')).toBeVisible()
    },
    floor  : 600,
    narrow : 390,
    path   : '/reproduce/clone',
    shown  : async () => {},
    where  : 'on From a Fresh Clone'
  },
  {
    extra  : async () => {},
    floor  : 460,
    narrow : 1024,
    path   : '/',
    shown  : (page: Page) => page.locator('[data-sounding="rung"][href*="/reproduce/"]').focus(),
    where  : 'in First Soundings’ window'
  }
] as const

/** Whether a line of the Reproduce title card words crosses the compass rose. */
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

/** Computed colors of the nav bar gradient, edge rule, and sidebar. */
const painted = () => {
  const [bar, rule, sidebar] = ['.VPNavBar', '.tm-rule', '.VPSidebar']
    .map(selector => getComputedStyle(document.querySelector(selector)!))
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
  const { peak, wiggled } = JSON.parse((await page.locator('html').getAttribute('data-seen'))!) as Seen
  return [wiggled, Math.round(peak)]
}

/** Reads frame and widget sizes on each of the next 180 animation frames. */
const sampled = (found: Element[]): Promise<number[][]> => new Promise(done => {
  const taken: number[][] = []
  const sample = (): void => {
    taken.push(found.flatMap(each => {
      const box   = each.getBoundingClientRect()
      const shown = each.firstElementChild!.getBoundingClientRect()
      return [box.width, box.height, shown.width, shown.height]
    }))
    if (taken.length < 180) requestAnimationFrame(sample)
    else done(taken)
  }
  sample()
})

const off = ([width, height, shownWidth, shownHeight]: number[]): boolean =>
  !(shownHeight! > 0 && Math.abs(height! - shownHeight!) <= 1 && Math.abs(width! - shownWidth!) <= 1)

/** Checks the Reproduce walkthrough's width, card edges, buoy centering, and transparent ground. */
const checkWalkthrough = async (page: Page, width: number) => {
  const walk    = (await page.locator('[data-visual="walkthrough"]').boundingBox())!
  const crossed = await page.locator('[data-visual="walkthrough"] > div > header').evaluate(crossesRose)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(STARTING)
  await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
  expect(crossed, 'the title words stand clear of the rose').toBe(false)
  expect([walk.x, walk.x + walk.width]).toStrictEqual([0, width])

  const cards = page.locator(
    '[data-visual="walkthrough"] > div > header, [data-visual="walkthrough"] > div > ol > li > div'
  )
  const edges = await cards.evaluateAll(boxes => boxes.map(box => {
    const { left, right } = box.getBoundingClientRect()
    return `${left} ${right}`
  }))
  expect(edges.length, 'the title card and the step cards').toBe(7)
  expect(new Set(edges).size, 'every card stands between the same two edges').toBe(1)

  const folds           = page.locator('[data-visual="walkthrough"] > :not([hidden]) > ol')
  const { buoys, line } = await folds.evaluate(list => ({
    buoys : [...list.querySelectorAll(':scope > li > span > svg')].map(buoy => {
      const { left, width: wide } = buoy.getBoundingClientRect()
      return left + wide / 2
    }),
    line  : list.getBoundingClientRect().left
          + CSSNumericValue.parse(getComputedStyle(list, '::before').left).to('px').value
  }))
  expect(buoys.every(center => Math.abs(center - line) < 1), `each buoy centers on the line at ${line}`).toBe(true)

  const parts = page.locator('[data-visual="walkthrough"]')
    .locator(':scope, :scope > div, :scope > div > *, :scope > div > ol > *, :scope > div > ol > * > div')
  const ground = async (dark: boolean) => {
    await page.evaluate(on => document.documentElement.classList.toggle('dark', on), dark)
    return new Set(await parts.evaluateAll(all => all.map(one => getComputedStyle(one).backgroundColor)))
  }
  const light = await ground(false)
  expect([light, await ground(true)], 'the walkthrough and its cards lay no ground of their own')
    .toStrictEqual([new Set(['rgba(0, 0, 0, 0)']), new Set(['rgba(0, 0, 0, 0)'])])
  await page.evaluate(() => document.documentElement.classList.toggle('dark', false))
  await expect(page.locator('main > .vp-doc > div > [data-visual] ~ *')).toHaveCount(0)
}

/** Checks the open step track split of the Reproduce overview at `split.width`. */
const checkSplit = async (page: Page, { size, track, what, width }: (typeof SPLITS)[number]) => {
  await page.setViewportSize({ height: 900, width })
  const panel  = page.locator('[data-visual="walkthrough"] [role="region"] > div').first()
  const tracks = await panel.evaluate(grid => {
    const style = getComputedStyle(grid)
    return [...style.gridTemplateColumns.split(' '), style.columnGap].map(Number.parseFloat)
  })
  expect(tracks).toHaveLength(3)
  expect(tracks[track], `${what} at ${width} px`).toBeCloseTo(size(tracks.reduce((sum, length) => sum + length)), 1)
  await expect(panel.locator('> div').first()).toHaveCSS('grid-template-columns', /^\d+(\.\d+)?px$/u)
}

/** Checks that the edge rule opens and closes the Reproduce sidebar by keyboard and pointer. */
const checkWideChrome = async (page: Page, width: number) => {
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
}

const checkScheme = async (page: Page, dark: boolean) => {
  await page.locator('.VPNavBarAppearance').getByRole('switch').setChecked(dark)
  await expect(page.locator('html.dark')).toHaveCount(Number(dark))
  const { bar, rule, sidebar } = await page.evaluate(painted)
  expect(rule).toBe(sidebar)
  expect(bar).toContain(`linear-gradient(to right, ${sidebar} `)
}

for (const { extra, floor, narrow, path, shown, where } of TERMINALS) {
  test(`the install terminal ${where} holds its rows at 1280 px and its 14 px type below ${floor} px`,
    async ({ tab }) => {
      await opened(tab, path, 1280)
      await tab.evaluate(async () => { await document.fonts.ready })
      await shown(tab)
      const screen = tab.getByLabel('Terminal, showing a fresh install')
      await expect(screen).toContainText(CLOSING)
      const [inner, wide] = await screen.evaluate(element => [element.clientWidth, element.scrollWidth])
      expect(wide, 'the install terminal’s rows run no wider than its screen').toBeLessThanOrEqual(inner)
      await extra(tab)
      await tab.setViewportSize({ height: 900, width: narrow })
      await shown(tab)
      await expect(screen).toHaveCSS('font-size', '14px')
    })
}

test('the table promises’ rule of ticks keeps both turns inside its column at 390 and 768 px', async ({ tab }) => {
  await opened(tab, '/methods/graph', 390)
  const rule = tab.getByRole('group', { name: 'The step the card shows' })
  expect(await rule.evaluate(row => row.scrollWidth - row.clientWidth), 'the rule runs past its column at 390 px').toBe(0)
  await tab.setViewportSize({ height: 900, width: 768 })
  expect(await rule.evaluate(row => row.scrollWidth - row.clientWidth), 'the rule runs past its column at 768 px').toBe(0)
})

for (const width of WIDTHS) {
  test(`the Reproduce overview lays out its walkthrough and Menu sidebar at ${width} px`, async ({ page }) => {
    await opened(page, '/reproduce/', width)
    await checkWalkthrough(page, width)
    const sidebar = page.locator('.VPSidebar')
    await expect(page.getByRole('button', { name: 'Show sidebar' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'On This Page' })).toHaveCount(0)
    await expect(sidebar).not.toBeInViewport()
    await page.locator('.VPLocalNav').getByRole('button', { name: 'Menu' }).click()
    await expect(sidebar).toBeInViewport({ ratio: 1 })
  })
}

for (const { splits, width } of WIDE) {
  test(`the Reproduce overview lays out its walkthrough, splits, footer, and edge rule at ${width} px`,
    async ({ page }) => {
      await opened(page, '/reproduce/', width)
      await checkWalkthrough(page, width)
      expect((await page.locator('.VPDocFooter').boundingBox())!.width).toBe(688)
      await splits.reduce<Promise<void>>(async (done, split) => {
        await done
        await checkSplit(page, split)
      }, Promise.resolve())
      await page.setViewportSize({ height: 900, width })
      await checkWideChrome(page, width)
      await checkScheme(page, false)
      await checkScheme(page, true)
    })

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

test('step 3 of the Reproduce overview keeps its frame as tall as the clone while the clone fills', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await opened(page, '/reproduce/', 1280)
  await page.locator('[data-visual="walkthrough"] [id$="-head-3"]').click()
  const frames = page.locator('[data-visual="walkthrough"] [id$="-panel-3"] .overflow-hidden:has(> .vp-doc)')
  await expect(frames).toHaveCount(1)
  const sizes = await frames.evaluateAll(sampled)
  expect(sizes.filter(off), 'animation frames with the frame off the clone\'s size during the fill').toEqual([])
})

for (const name of built) {
  test(`${name} at 390 and 768 px`, async ({ tab }) => {
    await opened(tab, `/${name}`, 390)
    await tab.evaluate(async () => { await document.fonts.ready })
    expect(await tab.evaluate(() => document.documentElement.scrollWidth), 'the page runs no wider than 390 px')
      .toBeLessThanOrEqual(390)
    await tab.setViewportSize({ height: 900, width: 768 })
    expect(await tab.evaluate(() => document.documentElement.scrollWidth), 'the page runs no wider than 768 px')
      .toBeLessThanOrEqual(768)
  })
}
