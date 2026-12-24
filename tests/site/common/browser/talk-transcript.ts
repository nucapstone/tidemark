import { expect } from 'vitest'

import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { lineAt } from '../../../../docs/.vitepress/lib/shared/talk/recording/recording.ts'
import type { Page } from './page.ts'
import { OPEN, SPEAKER, unfolded } from './talk-layout.ts'
import { moment, playhead } from './talk.ts'

export const CLOSING = RECORDING.slides[12]![0]!

const SHEET = 'section[aria-label="Transcript"]'
const LINES = `${SHEET} button.tm-talk-tbeat`

/** Reads the transcript from a page opened at the closing chapter. */
export async function closingTranscript(page: Page, width: number): Promise<void> {
  await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(CLOSING, 2)
  await expect.poll(page.locator('.tm-talk-caption').text).toContain("crew's job,")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  await expect.poll(page.locator(SPEAKER).text).toBe('James')
  await unfolded(page, width)
  const trigger = page.locator(OPEN)
  await trigger.click()
  const lines = page.locator(LINES)
  await expect.poll(lines.count).toBe(RECORDING.lines.length)
  const index = RECORDING.lines.findIndex(line => line.at >= CLOSING)
  await expect.poll(page.locator(LINES, index).intersection).toBeGreaterThan(0)
  const line = page.locator(LINES, index + 1)
  await line.click()
  const at = RECORDING.lines[index + 1]!.at
  await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(at, 2)
  await expect.poll(() => line.attribute('aria-current')).toBe('true')
  await page.press('KeyT')
  await expect.poll(trigger.focused).toBe(true)
}

/**
 * Follows the transcript by keyboard from a page opened at 304 seconds, then
 * closes it.
 */
export async function transcriptJumps(page: Page, width: number): Promise<void> {
  const index = lineAt(RECORDING.lines, 304, RECORDING.voices)
  const caption = page.locator('.tm-talk-caption [aria-current]')
  await expect.poll(caption.text).toBe(RECORDING.lines[index]!.words)
  await page.press('KeyT')
  const active = page.locator(`${SHEET} button[aria-current]`)
  await expect.poll(active.focused).toBe(true)
  await expect.poll(active.intersection).toBeGreaterThan(0)
  await page.press('Enter')
  await expect.poll(() => moment(page)).toBe(RECORDING.lines[index]!.at)
  const other = RECORDING.lines[3]!
  const line = page.locator(LINES, 3)
  await expect.poll(page.locator(`${LINES} .tm-talk-twords`, 3).text).toBe(other.words)
  await line.focus()
  await page.press('Enter')
  await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(other.at, 2)
  await expect.poll(() => line.attribute('aria-current')).toBe('true')
  await expect.poll(caption.text).toBe(other.words)
  await page.locator(`${SHEET} button[aria-label="Close transcript"]`).click()
  // Below 60rem the trigger sits in the closed More panel, so focus returns to More.
  await expect.poll(page.locator(width < 960 ? '.tm-talk-bar-more' : OPEN).focused).toBe(true)
}
