import path from 'node:path'

import { type Locator, type Page, expect } from '@playwright/test'

import { docsDir }   from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { heldIn }    from '../../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { FOLDER }    from '../../../../docs/.vitepress/lib/shared/talk/tracks.ts'

export const FILE = path.join(docsDir(import.meta.url), '.vitepress/dist', FOLDER, RECORDING.file)

/** Reads the recording's playhead and whether it plays. */
export const playhead = (page: Page) => page.locator('audio').evaluate(audio => ({
  paused : (audio as HTMLAudioElement).paused,
  time   : (audio as HTMLAudioElement).currentTime
}))

/** Waits for the recording's metadata, so a seek has a place to go. */
export async function loaded(page: Page): Promise<void> {
  const ready = () => page.locator('audio').evaluate(audio => (audio as HTMLAudioElement).readyState)
  await expect.poll(ready).toBeGreaterThan(0)
}

/** Returns the visible timeline container selector for `width`. */
export const timelineScope = (width: number): string => width >= 1024 ? '.tm-talk-rail' : '.tm-talk-mbar'

/** Picks a slide block from whichever timeline rail/tape is visible at the current width. */
export async function chosen(page: Page, slide: number, width: number): Promise<void> {
  await page.locator('audio').evaluate(player => { (player as HTMLAudioElement).muted = true })
  const num = String(slide).padStart(2, '0')
  await page.locator(timelineScope(width)).getByRole('button', { name: new RegExp(`^Slide ${num}:`, 'u') }).click()
  await expect.poll(async () => (await playhead(page)).paused).toBe(false)
}

/** Starts the recording without sounding it and reads its length in seconds. */
export const played = (page: Page) => page.locator('audio').evaluate(async player => {
  const audio = player as HTMLAudioElement
  audio.muted = true
  await audio.play()
  return { duration: audio.duration, src: audio.currentSrc }
})

/** macOS WebKit uses Option+Tab for buttons without Full Keyboard Access. */
export const nextFocus = (browser: string): string =>
  browser === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'

export async function seekKey(page: Page, key: string, expected: number): Promise<void> {
  await page.keyboard.press(key)
  await expect.poll(() => heldIn(new URL(page.url()).hash)).toBe(expected)
  // currentTime can report the requested value before WebKit completes the seek.
  await expect(page.locator('audio')).toHaveJSProperty('seeking', false)
  await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(expected, 2)
}

export async function edgeTip(page: Page, tape: Locator, x: number): Promise<void> {
  await tape.hover({ position: { x, y: 8 } })
  const tip = page.locator('.tm-talk-ttip')
  await expect(tip).toBeVisible()
  const bounds = (await tip.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
}

/** Drag past the lane but halfway along the original time axis. */
export async function dragOutside(page: Page, chapter: Locator, width: number): Promise<void> {
  const field = page.locator(timelineScope(width)).locator('[role="group"]')
  // Let late web fonts settle before taking the same geometry snapshot as the player.
  await page.evaluate(async () => { await document.fonts.ready })
  // Firefox reports off-window pointer moves as (0, -85). Keep the full drag on screen.
  await field.scrollIntoViewIfNeeded()
  await chapter.hover()
  const box = (await field.boundingBox())!
  await page.mouse.down()
  const x = width < 1024 ? box.x + box.width / 2 : box.x + box.width + 15
  const y = width < 1024 ? box.y + box.height + 15 : box.y + box.height / 2
  await page.mouse.move(x, y, { steps: 8 })
}
