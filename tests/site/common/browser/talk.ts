import { hash } from 'node:crypto'
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { expect } from 'vitest'

import * as paths from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { heldIn } from '../../../../docs/.vitepress/lib/shared/talk/recording/recording.ts'
import { FOLDER, TRACKS } from '../../../../docs/.vitepress/lib/shared/talk/recording/tracks.ts'
import { audit } from './fixtures.ts'
import type { Locator, Page } from './page.ts'

/**
 * Pages puts the release asset in the build. In a checkout the same master
 * can sit in the cache shared by its worktrees. Verify the recording before playback.
 */
export function stageRecording(): boolean {
  const file = path.join(paths.siteDir(import.meta.url), 'dist', FOLDER, RECORDING.file)
  const root = paths.repoRoot(import.meta.url)
  const cache = path.join('.cache', `talk-${RECORDING.talk}`, RECORDING.file)
  const parent = path.dirname(root)
  const files = [path.join(paths.publicDir(import.meta.url), FOLDER, RECORDING.file), path.join(root, cache)]
  if (path.basename(parent) === 'worktrees') files.push(path.join(path.dirname(parent), cache))
  const source = existsSync(file)
    ? file
    : (process.env.TIDEMARK_TALK_MASTER ?? files.find(candidate => existsSync(candidate)))
  if (!source) return false
  if (hash('sha256', readFileSync(source)) !== RECORDING.sha256) {
    throw new Error(`The talk master does not match the SHA-256 pinned for ${RECORDING.file}`)
  }
  if (source !== file) {
    mkdirSync(path.dirname(file), { recursive: true })
    copyFileSync(source, file, constants.COPYFILE_EXCL)
  }
  return true
}

export const moment = async (page: Page) => heldIn(await page.evaluate(() => location.hash))

export const chapterButton = (page: Page, slide: number) =>
  page.locator(`${TIMELINE} button[aria-label^="Slide ${String(slide).padStart(2, '0')}:"]`)

/** Reads the recording's playhead and whether it plays. */
export const playhead = (page: Page) =>
  page.locator('audio').evaluate(audio => ({
    paused: (audio as HTMLAudioElement).paused,
    time: (audio as HTMLAudioElement).currentTime
  }))

/** Waits for the recording's metadata, so a seek has a place to go. */
export async function loaded(page: Page): Promise<void> {
  const ready = () => page.locator('audio').evaluate(audio => (audio as HTMLAudioElement).readyState)
  await expect.poll(ready).toBeGreaterThan(0)
}

/** The three speakers’ tracks, which are the one timeline at every width. */
export const TIMELINE = '.tm-talk-tfield'

/** Picks a slide’s stretch of the timeline, which plays it. */
export async function chosen(page: Page, slide: number): Promise<void> {
  await page.locator('audio').evaluate(player => {
    ;(player as HTMLAudioElement).muted = true
  })
  await chapterButton(page, slide).click()
  await expect.poll(async () => (await playhead(page)).paused).toBe(false)
}

/** Starts the recording without sounding it and reads its length in seconds. */
export const played = (page: Page) =>
  page.locator('audio').evaluate(async player => {
    const audio = player as HTMLAudioElement
    audio.muted = true
    await audio.play()
    return { duration: audio.duration, src: audio.currentSrc }
  })

/**
 * A first Play press on a loaded page lands past the silent opening at once, and
 * drops its waiting state as the sound moves.
 */
export async function firstPress(page: Page): Promise<void> {
  const audio = page.locator('audio')
  await audio.evaluate(player => {
    ;(player as HTMLAudioElement).muted = true
  })
  await expect.poll(() => audio.evaluate(player => (player as HTMLAudioElement).preload)).toBe('auto')
  const play = page.locator('.tm-talk-play')
  await play.click()
  expect((await playhead(page)).time).toBeGreaterThanOrEqual(0.55)
  await expect.poll(async () => (await playhead(page)).time).toBeGreaterThan(0.6)
  await expect.poll(() => play.attribute('aria-busy')).toBe('false')
}

export async function seekKey(
  page: Page,
  key: Parameters<Page['press']>[0],
  expected: number,
  shift = false
): Promise<void> {
  await page.press(key, shift)
  await expect.poll(() => moment(page)).toBe(expected)
  // currentTime can report the requested value before the browser completes the seek.
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.seeking)).toBe(false)
  await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(expected, 2)
}

export async function keyboardChapter(page: Page, start: number): Promise<void> {
  const audio = page.locator('audio')
  await audio.evaluate(player => {
    ;(player as HTMLAudioElement).muted = true
  })
  await chapterButton(page, 1).focus()
  await page.press('Tab')
  const second = chapterButton(page, 2)
  await expect.poll(second.focused).toBe(true)
  await page.press('Enter')
  await expect.poll(async () => (await playhead(page)).paused).toBe(false)
  await expect.poll(() => moment(page)).toBe(start)
  const end = RECORDING.voices![1]![1]!
  await audio.evaluate((player, at) => {
    ;(player as HTMLAudioElement).currentTime = at
  }, end - 0.75)
  await expect.poll(async () => (await playhead(page)).paused).toBe(true)
  await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(end, 2)
  await expect.poll(() => second.attribute('aria-current')).toBe('true')
  await expect.poll(() => moment(page)).toBe(end)
}

export async function sliderKeys(page: Page): Promise<void> {
  const slider = page.locator(`${TIMELINE} [role="slider"][aria-label="Seek recording"]`)
  await slider.focus()
  await seekKey(page, 'End', RECORDING.duration)
  await seekKey(page, 'Home', 0)
  await seekKey(page, 'PageUp', 10)
  await seekKey(page, 'ArrowRight', 11)
  await seekKey(page, 'ArrowUp', 12)
  await seekKey(page, 'ArrowDown', 11)
  await seekKey(page, 'PageDown', 1)
  await seekKey(page, 'ArrowLeft', 0.9, true)
  await expect.poll(() => slider.attribute('aria-valuenow')).toBe('0.9')
  await expect.poll(() => slider.attribute('aria-valuetext')).toMatch(/of 9:59/u)
}

/** Outside controls and held keys leave playback alone. */
export async function playbackKeys(page: Page): Promise<void> {
  const link = page.locator('.VPSidebar a')
  await link.focus()
  await page.press('ArrowRight')
  await page.press('KeyM')
  await page.press('KeyT')
  await expect.poll(link.focused).toBe(true)
  expect((await playhead(page)).time).toBeLessThanOrEqual(0.55)
  const play = page.locator('.tm-talk-play')
  await play.focus()
  await play.evaluate(button => {
    for (const key of ['m', 't', ' '])
      button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key, repeat: true }))
  })
  await expect.poll(page.locator('button[aria-label="Mute audio"]').visible).toBe(true)
  await expect.poll(play.focused).toBe(true)
  await play.evaluate(button => {
    const player = document.querySelector('audio')!
    player.muted = true
    const control = button as HTMLButtonElement
    control.click()
    control.click()
  })
  expect((await playhead(page)).paused).toBe(true)
  await expect.poll(() => play.attribute('aria-pressed')).toBe('false')
}

/** Zoom hands the arrows to the slide immediately and returns focus when the slide fits. */
export async function panSlide(page: Page): Promise<void> {
  const slide = page.locator('[role="region"][aria-label="Slide"]')
  const zoom = page.locator('button[aria-label="Zoom slide"]')
  expect(await slide.evaluate(frame => frame.scrollWidth)).toBeLessThanOrEqual(390)
  await zoom.focus()
  await page.press('Enter')
  await expect.poll(slide.focused).toBe(true)
  await page.press('ArrowRight')
  await expect.poll(() => slide.evaluate(frame => frame.scrollLeft)).toBeGreaterThan(0)
  await page.press('Tab')
  await expect.poll(zoom.focused).toBe(true)
  await page.press('Enter')
  await expect.poll(() => slide.attribute('tabindex')).toBeNull()
  await expect.poll(zoom.focused).toBe(true)
}

async function edgeTip(page: Page, tape: Locator, x: number): Promise<void> {
  await tape.scroll()
  const box = await tape.boundingBox()
  await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + x, y: box.y + 8 })
  const tip = page.locator('.tm-talk-ttip')
  await expect.poll(tip.visible).toBe(true)
  const bounds = await tip.boundingBox()
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
}

export async function tapeEdges(page: Page): Promise<void> {
  const tape = page.locator('.tm-talk-tfield')
  const box = await tape.boundingBox()
  await edgeTip(page, tape, 1)
  await edgeTip(page, tape, box.width - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
}

/** Drag past the lane but halfway along the original time axis. */
export async function dragOutside(page: Page, chapter: Locator) {
  const field = page.locator(TIMELINE)
  // Let late web fonts settle before taking the same geometry snapshot as the player.
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await field.scroll()
  const from = await chapter.center()
  const box = await field.boundingBox()
  return page.drag(from, { x: box.x + box.width / 2, y: box.y + box.height + 15 })
}

/** Returns a slide’s number button under the timeline, which seeks without playing. */
export function slideNumber(page: Page, slide: number): Locator {
  return page.locator(`.tm-talk-index button[aria-label^="Jump to slide ${String(slide).padStart(2, '0')}:"]`)
}

/** Inspect the live third beat of the method slide in both page themes. */
export async function datumChain(page: Page, width: number, check: typeof expect): Promise<void> {
  await slideNumber(page, 7).click()
  await check.poll(() => page.evaluate(() => document.querySelector('audio')!.seeking)).toBe(false)
  await page.press('Digit3')
  await check.poll(() => chapterButton(page, 7).attribute('aria-current')).toBe('true')
  await check.poll(page.locator('.tm-talk-beatno').text).toBe('BEAT 03 / 05')
  await check
    .poll(() => page.locator('.tm-talk-fkey').evaluateAll(nodes => nodes.map(node => node.textContent)))
    .toEqual(['DATUM', 'CHAIN', 'VARIABLE'])
  const chain = page.locator('.tm-talk-fact', 1)
  const tokens = '.tm-talk-caption [role="button"]'
  const index = await page
    .locator(tokens)
    .evaluateAll(nodes => nodes.findIndex(node => node.textContent === "geoid's height"))
  check(index).toBeGreaterThanOrEqual(0)
  const token = page.locator(tokens, index)
  await token.hover()
  await check.poll(() => chain.evaluate(node => node.className)).toMatch(/tm-talk-fact-on/u)
  await token.focus()
  await page.press('Enter')
  await check.poll(() => chain.attribute('aria-pressed')).toBe('true')
  const clear = page.locator('.tm-talk-linked button')
  await check.poll(clear.text).toBe('CLEAR')
  await clear.focus()
  await page.press('Enter')
  await check.poll(token.focused).toBe(true)
  await chain.scroll()
  const before = await chain.boundingBox()
  await chain.click()
  await check.poll(clear.visible).toBe(true)
  check(await chain.boundingBox()).toEqual(before)
  await page.locator('.tm-talk-fact').hover()
  await check.poll(page.locator('.tm-talk-fact-on .tm-talk-fkey').text).toBe('CHAIN')
  await check.poll(() => token.evaluate(node => node.className)).toMatch(/tm-talk-highlight/u)
  await clear.focus()
  await page.press('Enter')
  await check.poll(chain.focused).toBe(true)
  await page.press('Space')
  await check.poll(() => chain.attribute('aria-pressed')).toBe('true')
  check((await playhead(page)).paused).toBe(true)
  await factLayout(page, width, check)
  const violations = await audit(page)
  check(violations.map(rule => rule.id)).toEqual([])
}

async function factLayout(page: Page, width: number, check: typeof expect) {
  const facts = await page.locator('.tm-talk-facts').boundingBox()
  const voice = await page.locator('.tm-talk-voice').boundingBox()
  // Between a tablet and a desk the two sit side by side, and elsewhere the cards stack under the words.
  if (width >= 768 && width < 1280) check(voice.x + voice.width).toBeLessThanOrEqual(facts.x)
  else check(voice.y + voice.height).toBeLessThanOrEqual(facts.y)
  check(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
}

/** Both text tracks and the recording use the page's own origin. */
export async function recordingTracks(page: Page, baseURL: string): Promise<void> {
  const audio = page.locator('audio')
  await expect.poll(() => page.locator('audio source').attribute('type')).toBe('audio/webm')
  const [src, captions, chapters] = await audio.evaluate(player => [
    player.querySelector('source')!.src,
    ...[...player.querySelectorAll('track')].map(track => track.src)
  ])
  for (const address of [src, captions, chapters]) {
    expect(new URL(address!).origin).toBe(new URL(baseURL).origin)
  }
  expect(src).toContain(`/${FOLDER}/${RECORDING.file}`)
  expect(captions).toContain(TRACKS.captions)
  expect(chapters).toContain(TRACKS.chapters)
  const transcript = await fetch(captions!)
  const headings = await fetch(chapters!)
  expect((await transcript.text()).match(/-->/gu)).toHaveLength(RECORDING.lines.length)
  expect((await headings.text()).match(/-->/gu)).toHaveLength(13)
}
