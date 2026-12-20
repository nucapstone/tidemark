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

/**
 * Reads the recording's playhead and whether it plays.
 */
const playhead = (page: Page) => page.locator('audio').evaluate(audio => ({
  paused : (audio as HTMLAudioElement).paused,
  time   : (audio as HTMLAudioElement).currentTime
}))

/**
 * Waits for the recording's metadata, so a seek has a place to go.
 */
async function loaded(page: Page): Promise<void> {
  const ready = () => page.locator('audio').evaluate(audio => (audio as HTMLAudioElement).readyState)
  await expect.poll(ready).toBeGreaterThan(0)
}

/**
 * Presses the chapter of a slide, which plays that slide, then holds the
 * recording at its start without having sounded it.
 */
async function chosen(page: Page, slide: number): Promise<void> {
  const audio = page.locator('audio')
  await audio.evaluate(player => { (player as HTMLAudioElement).muted = true })
  await page.getByRole('button', { name: new RegExp(`^${slide}\\. `, 'u') }).click()
  await audio.evaluate(player => { (player as HTMLAudioElement).pause() })
  await expect.poll(() => audio.evaluate(player => {
    const media = player as HTMLAudioElement
    return media.paused && !media.seeking
  })).toBe(true)
}

/**
 * On macOS WebKit, Option+Tab moves focus to buttons unless Full Keyboard Access is enabled.
 */
const nextFocus = (browser: string): string =>
  browser === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'

/**
 * Starts the recording without sounding it and reads its length in seconds.
 */
const played = (page: Page) => page.locator('audio').evaluate(async player => {
  const audio = player as HTMLAudioElement
  audio.muted = true
  await audio.play()
  return { duration: audio.duration, src: audio.currentSrc }
})

test('pans the figure with the keyboard on a phone without widening the page', async ({ page }) => {
  await opened(page, PAGE, 390)
  const slide = page.getByRole('region', { exact: true, name: 'Slide' })
  expect(await slide.evaluate(frame => frame.scrollWidth > frame.clientWidth)).toBe(true)
  await slide.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => slide.evaluate(frame => frame.scrollLeft)).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

for (const width of [1280, 1920] as const) {
  test(`sets the chapters beside the stage at ${width} px with no On This Page column`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
    const figure   = (await page.locator('section[aria-label="The recorded talk"] figure').boundingBox())!
    const chapters = (await page.getByRole('navigation', { name: 'Chapters' }).boundingBox())!
    expect(chapters.x).toBeGreaterThan(figure.x + figure.width)
    expect(chapters.y).toBeLessThan(figure.y + figure.height)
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
      await page.getByRole('button', { name: 'Open the transcript' }).click()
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

  test.describe(`at ${width} px, by chapter`, () => {
    test('plays one slide and stops before the next chapter', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const audio = page.locator('audio')
      const end   = RECORDING.voices![0]![1]!
      await audio.evaluate(player => { (player as HTMLAudioElement).muted = true })
      await page.getByRole('button', { name: 'Play this slide' }).click()
      await expect.poll(async () => (await playhead(page)).paused).toBe(false)
      await audio.evaluate((player, seconds) => { (player as HTMLAudioElement).currentTime = seconds }, end - 1)
      await expect.poll(async () => (await playhead(page)).paused).toBe(true)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(end, 1)
      await expect(page.getByRole('button', { name: /^1\. /u })).toHaveAttribute('aria-current', 'true')
    })

    test('seeks to a chapter and sets the moment in the address', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(MEASURE, 0)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(MEASURE, 0)
      await expect(page.getByRole('button', { name: /^3\. /u })).toHaveAttribute('aria-current', 'true')
      const figure = page.locator(FIGURE)
      await expect(figure).toHaveAttribute('aria-label', 'One number, read two ways')
      await expect(page.locator(SPEAKER)).toHaveText('Emma')
    })
  })

  test.describe(`at ${width} px, by beat and address`, () => {
    test('draws the figure at the beat of the moment', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(MEASURE, 0)
      const status = page.locator('figcaption [aria-live]')
      await page.getByRole('button', { name: 'Next beat' }).click()
      await expect(status).toHaveText('One number, read two ways, beat 2')
      const beat  = Number(/\d+$/u.exec(await status.innerText())![0]) - 1
      const parts = await page.locator(FIGURE).evaluate(svg => {
        const timed = svg.querySelectorAll<SVGElement>('[data-at]:not([data-until])')
        return [...timed].map(part => [Number(part.dataset['at']), part.classList.contains('on')] as const)
      })
      expect(parts.length).toBeGreaterThan(0)
      expect(parts.filter(([at, on]) => on !== (at <= beat))).toEqual([])
    })

    test('opens a shared address at its moment', async ({ page }) => {
      await opened(page, `${PAGE}#t=${CLOSING}`, width)
      await loaded(page)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(CLOSING, 0)
      await expect(page.getByRole('button', { name: /^13\. /u })).toHaveAttribute('aria-current', 'true')
      await expect(page.locator(SPEAKER)).toHaveText('James')
      const first = RECORDING.lines.find(line => line.at >= CLOSING)!
      await page.getByRole('button', { name: 'Open the transcript' }).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { exact: true, name: first.words })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(first.at, 0)
    })
  })

  test.describe(`at ${width} px, by line and key`, () => {
    test('seeks to a transcript line on a press and marks the line spoken', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const disclosure = page.getByRole('button', { name: 'Open the transcript' })
      await disclosure.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: 'Close the transcript' })).toHaveAttribute('aria-expanded', 'true')
      const line   = RECORDING.lines[3]!
      const button = page.getByRole('button', { exact: true, name: line.words })
      await button.click()
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(line.at, 0)
      await expect(button).toHaveAttribute('aria-current', 'true')
    })

    test('hands the figure to the reader while paused and takes it back on play', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 2)
      const status = page.locator('figcaption [aria-live]')
      await expect(status).toHaveText('Who reads Maine\'s tide, beat 1')
      await expect(page.locator(SPEAKER)).toHaveText('Kaylee')
      await page.getByRole('button', { name: 'Next beat' }).click()
      await expect(status).toHaveText('Who reads Maine\'s tide, beat 2')
      expect((await playhead(page)).paused).toBe(true)
      await played(page)
      await expect(page.getByRole('button', { name: 'Next beat' })).toBeDisabled()
      await page.locator('audio').evaluate(audio => { (audio as HTMLAudioElement).pause() })
      await expect(page.getByRole('button', { name: 'Next beat' })).toBeEnabled()
    })

    test('reaches every control from the keyboard', async ({ browserName, page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.locator('audio').evaluate(player => { (player as HTMLAudioElement).muted = true })
      await page.getByRole('button', { name: /^1\. /u }).focus()
      await page.keyboard.press(nextFocus(browserName))
      await expect(page.getByRole('button', { name: /^2\. /u })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: /^2\. /u })).toHaveAttribute('aria-current', 'true')
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(READERS, 0)
      await expect.poll(async () => (await playhead(page)).time).toBeGreaterThanOrEqual(READERS - 0.5)
      expect((await playhead(page)).time).toBeLessThan(MEASURE)
    })
  })
}
