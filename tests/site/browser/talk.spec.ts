import { AxeBuilder }        from '@axe-core/playwright'
import { type Page, expect } from '@playwright/test'

import { RECORDING }    from '../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { TRACKS }       from '../../../docs/.vitepress/lib/shared/talk/tracks.ts'
import { opened, test } from '../common/browser/fixtures.ts'

const WIDTHS                        = [390, 1920] as const
const PAGE                          = '/background/talk'
const [, SURVEY, READINGS, STUDIES] = RECORDING.slides.map(([at]) => at!) as [number, number, number, number]

/**
 * Reads the recording's playhead and whether it plays.
 */
const playhead = (page: Page) => page.locator('video').evaluate(video => ({
  paused : (video as HTMLVideoElement).paused,
  time   : (video as HTMLVideoElement).currentTime
}))

/**
 * Waits for the recording's file and tracks to load, so a seek has a place to go.
 */
async function loaded(page: Page): Promise<void> {
  await expect.poll(() => page.locator('video').evaluate(video => (video as HTMLVideoElement).readyState)).toBeGreaterThan(0)
}

for (const width of WIDTHS) {
  test.describe(`at ${width} px`, () => {
    test('plays the recording and its tracks from the site\'s own origin', async ({ baseURL, page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const [src, captions, chapters] = await page.locator('video').evaluate(video => [
        (video as HTMLVideoElement).currentSrc,
        ...[...video.querySelectorAll('track')].map(track => track.src)
      ])
      for (const address of [src, captions, chapters]) expect(address!.startsWith(baseURL!)).toBe(true)
      expect(captions).toContain(TRACKS.captions)
      expect(chapters).toContain(TRACKS.chapters)
      const duration = await page.locator('video').evaluate(video => (video as HTMLVideoElement).duration)
      expect(duration).toBeCloseTo(RECORDING.duration, 0)
    })

    test('seeks to a chapter and sets the moment in the address', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.getByRole('button', { name: /^3\. /u }).click()
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(READINGS, 0)
      expect(new URL(page.url()).hash).toBe(`#t=${READINGS}`)
      await expect(page.getByRole('button', { name: /^3\. /u })).toHaveAttribute('aria-current', 'true')
      await expect(page.locator('figure svg.tk-slide')).toHaveAttribute('aria-label', 'One Number, Read Two Ways')
    })

    test('draws the figure at the beat of the moment', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.getByRole('button', { name: /^3\. /u }).click()
      const status = page.locator('figcaption [aria-live]')
      await page.getByRole('button', { name: 'Next beat' }).click()
      await expect(status).toHaveText('One Number, Read Two Ways, beat 2')
      const beat  = Number(/\d+$/u.exec(await status.innerText())![0]) - 1
      const parts = await page.locator('figure svg.tk-slide').evaluate(svg => [...svg.querySelectorAll<SVGElement>('[data-at]:not([data-until])')]
        .map(part => [Number(part.dataset['at']), part.classList.contains('on')] as const))
      expect(parts.length).toBeGreaterThan(0)
      expect(parts.filter(([at, on]) => on !== at <= beat)).toEqual([])
    })

    test('opens a shared address at its moment', async ({ page }) => {
      await opened(page, `${PAGE}#t=${STUDIES}`, width)
      await loaded(page)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(STUDIES, 0)
      await expect(page.getByRole('button', { name: /^4\. /u })).toHaveAttribute('aria-current', 'true')
    })

  })

  test.describe(`at ${width} px, by line and key`, () => {
    test('seeks to a transcript line on a press and marks the line spoken', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const line = RECORDING.lines[3]!
      await page.getByRole('button', { name: line.words }).click()
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(line.at, 0)
      await expect(page.getByRole('button', { name: line.words })).toHaveAttribute('aria-current', 'true')
    })

    test('hands the figure to the reader while paused and takes it back on play', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.getByRole('button', { name: /^2\. /u }).click()
      const status = page.locator('figcaption [aria-live]')
      await expect(status).toHaveText('Who Reads Maine’s Tide, beat 1')
      await page.getByRole('button', { name: 'Next beat' }).click()
      await expect(status).toHaveText('Who Reads Maine’s Tide, beat 2')
      expect((await playhead(page)).paused).toBe(true)
      await page.locator('video').evaluate(async video => { (video as HTMLVideoElement).muted = true; await (video as HTMLVideoElement).play() })
      await expect(page.getByRole('button', { name: 'Next beat' })).toBeDisabled()
      await page.locator('video').evaluate(video => { (video as HTMLVideoElement).pause() })
      await expect(page.getByRole('button', { name: 'Next beat' })).toBeEnabled()
    })

    test('reaches every control from the keyboard', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.getByRole('button', { name: /^1\. /u }).focus()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: /^2\. /u })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(SURVEY, 0)
    })

    test('keeps the page within the window and passes its accessibility checks', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze()
      expect(violations.map(rule => rule.id)).toEqual([])
    })
  })
}
