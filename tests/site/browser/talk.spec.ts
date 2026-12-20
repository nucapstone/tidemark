import { hash }                     from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path                         from 'node:path'

import { AxeBuilder }        from '@axe-core/playwright'
import { type Page, expect } from '@playwright/test'

import { docsDir }        from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { RECORDING }      from '../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { heldIn }         from '../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { FOLDER, TRACKS } from '../../../docs/.vitepress/lib/shared/talk/tracks.ts'
import { opened, test }   from '../common/browser/fixtures.ts'

const WIDTHS    = [390, 1920] as const
const PAGE      = '/background/talk'
const FILE      = path.join(docsDir(import.meta.url), '.vitepress/dist', FOLDER, RECORDING.file)
const AVAILABLE = existsSync(FILE) || !!process.env.TIDEMARK_TALK_MASTER
const READERS   = RECORDING.slides[1]![0]!
const MEASURE   = RECORDING.slides[2]![0]!
const CLOSING   = RECORDING.slides[12]![0]!
const FIGURE    = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'
const SPEAKER   = 'figure .tk-corner .tk-label text'

if (!AVAILABLE && !process.env.TEST_WORKER_INDEX) {
  const mark = process.env.GITHUB_ACTIONS ? '::warning title=Talk playback untested::' : ''
  console.warn(`${mark}Skipping talk playback and seeking. Set TIDEMARK_TALK_MASTER to the pinned master.`)
}

test.beforeAll(() => {
  if (AVAILABLE) expect(hash('sha256', readFileSync(FILE))).toBe(RECORDING.sha256)
})

/** Reads the recording's playhead and whether it plays. */
const playhead = (page: Page) => page.locator('audio').evaluate(audio => ({
  paused : (audio as HTMLAudioElement).paused,
  time   : (audio as HTMLAudioElement).currentTime
}))

/** Waits for the recording's metadata, so a seek has a place to go. */
async function loaded(page: Page): Promise<void> {
  const ready = () => page.locator('audio').evaluate(audio => (audio as HTMLAudioElement).readyState)
  await expect.poll(ready).toBeGreaterThan(0)
}

/** Returns the visible timeline container selector for `width`. */
const timelineScope = (width: number): string => width >= 1024 ? '.tm-talk-rail' : '.tm-talk-mbar'

/** Picks a slide block from whichever timeline rail/tape is visible at the current width. */
async function chosen(page: Page, slide: number, width: number): Promise<void> {
  const num = String(slide).padStart(2, '0')
  await page.locator(timelineScope(width)).getByRole('button', { name: new RegExp(`^Slide ${num}:`, 'u') }).click()
}

/** Starts the recording without sounding it and reads its length in seconds. */
const played = (page: Page) => page.locator('audio').evaluate(async player => {
  const audio = player as HTMLAudioElement
  audio.muted = true
  await audio.play()
  return { duration: audio.duration, src: audio.currentSrc }
})

test('shows the compact horizontal tape above a full-width stage on a 390 px phone with no overflow', async ({ page }) => {
  await opened(page, PAGE, 390)
  await expect(page.locator('.tm-talk-mbar')).toBeVisible()
  await expect(page.locator('.tm-talk-rail')).toBeHidden()
  const bar   = (await page.locator('.tm-talk-mbar').boundingBox())!
  const stage = (await page.locator('.tm-talk-stage').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(stage.y + 2)
  expect(stage.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

for (const width of [1280, 1920] as const) {
  test(`sets the vertical three-lane rail left of the wide stage at ${width} px with no On This Page column`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
    await expect(page.locator('.tm-talk-mbar')).toBeHidden()
    const rail  = (await page.locator('.tm-talk-rail').boundingBox())!
    const stage = (await page.locator('.tm-talk-stage').boundingBox())!
    expect(rail.x + rail.width).toBeLessThanOrEqual(stage.x)
    expect(rail.y).toBeLessThan(stage.y + stage.height)
    expect(stage.width).toBeGreaterThan(rail.width * 5)
  })
}

for (const width of WIDTHS) {
  test.describe(`at ${width} px`, () => {
    test('offers the recording and both tracks from the site\'s own origin', async ({ baseURL, page }) => {
      await opened(page, PAGE, width)
      const audio = page.locator('audio')
      await expect(audio.locator('source')).toHaveAttribute('type', 'audio/webm')
      const [src, captions, chapters] = await audio.evaluate(player => [
        player.querySelector('source')!.src,
        ...[...player.querySelectorAll('track')].map(track => track.src)
      ])
      for (const address of [src, captions, chapters]) {
        expect(new URL(address!).origin).toBe(new URL(baseURL!).origin)
      }
      expect(src).toContain(`/${FOLDER}/${RECORDING.file}`)
      expect(captions).toContain(TRACKS.captions)
      expect(chapters).toContain(TRACKS.chapters)
      const transcript = await page.request.get(captions!)
      const headings   = await page.request.get(chapters!)
      expect((await transcript.text()).match(/-->/gu)).toHaveLength(RECORDING.lines.length)
      expect((await headings.text()).match(/-->/gu)).toHaveLength(13)
    })

    test('keeps the page within the window and passes its accessibility checks', async ({ page }) => {
      await opened(page, PAGE, width)
      await page.locator(timelineScope(width)).getByRole('button', { name: 'Open transcript' }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze()
      expect(violations.map(rule => rule.id)).toEqual([])
    })
  })

  if (!AVAILABLE) continue

  test.describe(`at ${width} px, playback`, () => {
    test('starts the full recording on the site', async ({ baseURL, page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const { duration, src } = await played(page)
      expect(new URL(src).origin).toBe(new URL(baseURL!).origin)
      expect(duration).toBeCloseTo(RECORDING.duration, 0)
      await expect.poll(async () => (await playhead(page)).time).toBeGreaterThan(0)
    })
  })

  test.describe(`at ${width} px, by chapter and beat`, () => {
    test('seeks to a chapter and sets the moment in the address', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3, width)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(MEASURE, 0)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(MEASURE, 0)
      const figure = page.locator(FIGURE)
      await expect(figure).toHaveAttribute('aria-label', 'One number, read two ways')
      await expect(page.locator(SPEAKER)).toHaveText('Emma')
    })

    test('draws the figure at the beat of the moment and cross-highlights fact tokens', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3, width)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(MEASURE, 0)
      await page.getByRole('button', { name: 'Next beat' }).click()
      const beat  = 1
      const parts = await page.locator(FIGURE).evaluate(svg => {
        const timed = svg.querySelectorAll<SVGElement>('[data-at]:not([data-until])')
        return [...timed].map(part => [Number(part.dataset['at']), part.classList.contains('on')] as const)
      })
      expect(parts.length).toBeGreaterThan(0)
      expect(parts.filter(([at, on]) => on !== (at <= beat))).toEqual([])
      const firstFact = page.locator('button.tm-talk-fact').first()
      await firstFact.click()
      await expect(firstFact).toHaveAttribute('aria-pressed', 'true')
    })

    test('opens a shared address at its moment and jumps from the transcript sheet', async ({ page }) => {
      await opened(page, `${PAGE}#t=${CLOSING}`, width)
      await loaded(page)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(CLOSING, 0)
      await expect(page.locator(SPEAKER)).toHaveText('James')
      await page.keyboard.press('t')
      const sheet = page.getByRole('region', { name: 'Transcript' })
      await expect(sheet).toBeVisible()
      const secondSlideBeat = sheet.locator('button.tm-talk-tbeat').nth(3)
      await secondSlideBeat.click()
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(READERS, 0)
    })
  })
}
