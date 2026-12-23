import { expect } from 'vitest'

import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import type { Page } from './page.ts'
import { PAGE } from './talk-layout.ts'
import { TIMELINE, chapterButton, moment, playhead, seekKey } from './talk.ts'

/**
 * Waits for the recording to sound past `from`, within 4 s of it and at its
 * own speed, with the Play button showing that it plays. The element is read
 * unmuted, and the browser itself is muted.
 */
export async function sounding(page: Page, from: number): Promise<void> {
  const play = page.locator('.tm-talk-play')
  await expect.poll(async () => (await playhead(page)).time).toBeGreaterThan(from + 0.1)
  expect((await playhead(page)).time).toBeLessThan(from + 4)
  const sound = await page.locator('audio').evaluate(player => {
    const { muted, paused, playbackRate, volume } = player as HTMLAudioElement
    return { muted, paused, playbackRate, volume }
  })
  expect(sound).toEqual({ muted: false, paused: false, playbackRate: 1, volume: 1 })
  await expect.poll(() => play.attribute('aria-busy')).toBe('false')
  await expect.poll(() => play.attribute('aria-pressed')).toBe('true')
  expect(await play.attribute('aria-label')).toMatch(/^Pause /u)
}

/** Each way to a moment with Play still to press, or a chapter that plays at its own press. */
export const ROUTES = [
  { address: PAGE, from: 0.55, name: 'on a first press', start: (page: Page) => page.locator('.tm-talk-play').click() },
  {
    address: PAGE,
    from: 10,
    name: 'after a seek',
    start: async (page: Page) => {
      const slider = page.locator(`${TIMELINE} [role="slider"]`)
      await chapterButton(page, 1).focus()
      await page.press('Tab', true)
      await expect.poll(slider.focused).toBe(true)
      await seekKey(page, 'PageUp', 10)
      await page.locator('.tm-talk-play').click()
    }
  },
  {
    address: PAGE,
    from: RECORDING.slides[3]![0]!,
    name: 'from a chapter',
    start: (page: Page) => chapterButton(page, 4).click()
  },
  {
    address: `${PAGE}#t=83.5`,
    from: 83.5,
    name: 'from a shared address',
    start: (page: Page) => page.locator('.tm-talk-play').click()
  }
]

/** Taps the element from the middle of the screen, clear of the bars fixed over its edges. */
async function tap(page: Page, selector: string, index = 0): Promise<void> {
  const target = page.locator(selector, index)
  await target.evaluate(node => {
    node.scrollIntoView({ behavior: 'instant', block: 'center' })
  })
  await target.tap()
}

/**
 * A point of the timeline `share` of the way along it, in the middle of the
 * first speaker's track that holds no slide's button there, so a finger set on
 * it seeks. A finger set near the field's edge is taken by a button beside it.
 */
async function bare(page: Page, share: number): Promise<{ x: number; y: number }> {
  const point = await page.locator(TIMELINE).evaluate((field, along) => {
    field.scrollIntoView({ behavior: 'instant', block: 'center' })
    const { height, left, top, width } = field.getBoundingClientRect()
    const x = left + width * along
    for (const lane of [0, 1, 2]) {
      const y = top + (height * (lane + 0.5)) / 3
      const hit = document.elementFromPoint(x, y)
      if (hit && field.contains(hit) && !hit.closest('button')) return { x, y }
    }
    return null
  }, share)
  if (!point) throw new Error(`The timeline has no open point ${share} along it`)
  return point
}

/** Lays one finger on the timeline, slides it where `to` is given, and lifts it. */
async function finger(page: Page, from: number, to?: number): Promise<void> {
  const start = await bare(page, from)
  await page.command('Input.dispatchTouchEvent', { touchPoints: [start], type: 'touchStart' })
  if (to !== undefined) {
    const { x } = await bare(page, to)
    await page.command('Input.dispatchTouchEvent', { touchPoints: [{ x, y: start.y }], type: 'touchMove' })
  }
  await page.command('Input.dispatchTouchEvent', { touchPoints: [], type: 'touchEnd' })
}

const paused = async (page: Page) => (await playhead(page)).paused

/** Play and pause, the two beat arrows, and a chapter of the timeline. */
async function touchPlayback(page: Page): Promise<void> {
  const play = page.locator('.tm-talk-play')
  const beat = page.locator('.tm-talk-beatno')
  await tap(page, '.tm-talk-play')
  await sounding(page, 0.55)
  await tap(page, '.tm-talk-play')
  await expect.poll(() => paused(page)).toBe(true)
  await expect.poll(() => play.attribute('aria-pressed')).toBe('false')
  await tap(page, 'button[aria-label="Next beat"]')
  await expect.poll(beat.text).toContain('BEAT 02 /')
  await tap(page, 'button[aria-label="Previous beat"]')
  await expect.poll(beat.text).toContain('BEAT 01 /')
  await chapterButton(page, 4).evaluate(node => {
    node.scrollIntoView({ behavior: 'instant', block: 'center' })
  })
  await chapterButton(page, 4).tap()
  await sounding(page, RECORDING.slides[3]![0]!)
  await tap(page, '.tm-talk-play')
  await expect.poll(() => paused(page)).toBe(true)
}

/** A tap and a slide of the finger on the timeline, a speaker, and a slide's number. */
async function touchSeeks(page: Page): Promise<void> {
  expect(await page.locator(TIMELINE).evaluate(field => getComputedStyle(field).touchAction)).toBe('none')
  await finger(page, 0.5)
  await expect.poll(() => moment(page)).toBeCloseTo(RECORDING.duration / 2, -1)
  await finger(page, 0.25, 0.75)
  await expect.poll(() => moment(page)).toBeCloseTo(RECORDING.duration * 0.75, -1)
  expect(await paused(page)).toBe(true)
  await tap(page, '.tm-talk-faces button')
  await expect.poll(() => moment(page)).toBe(RECORDING.slides[0]![0])
  const number = '.tm-talk-index button:not(.tm-talk-index-minor)'
  const label = await page.locator(number, 1).attribute('aria-label')
  const slide = Number(/^Jump to slide (\d+):/u.exec(label ?? '')?.[1])
  await tap(page, number, 1)
  await expect.poll(() => moment(page)).toBe(RECORDING.slides[slide - 1]![0])
  expect(await paused(page)).toBe(true)
  await tap(page, '.tm-talk-play')
  await sounding(page, RECORDING.slides[slide - 1]![0]!)
}

/** A fact card, an underlined phrase, and ZOOM. */
async function touchSlide(page: Page): Promise<void> {
  const fact = page.locator('button.tm-talk-fact')
  await tap(page, 'button.tm-talk-fact')
  await expect.poll(() => fact.attribute('aria-pressed')).toBe('true')
  await tap(page, 'button.tm-talk-fact')
  await expect.poll(() => fact.attribute('aria-pressed')).toBe('false')
  const phrase = page.locator('.tm-talk-caption [role="button"]')
  await tap(page, '.tm-talk-caption [role="button"]')
  await expect.poll(() => phrase.evaluate(node => node.className)).toMatch(/tm-talk-highlight/u)
  const slide = page.locator('[role="region"][aria-label="Slide"]')
  await tap(page, 'button[aria-label="Zoom slide"]')
  await expect.poll(() => slide.attribute('tabindex')).toBe('0')
  expect(await slide.evaluate(frame => frame.scrollWidth - frame.clientWidth)).toBeGreaterThan(0)
  await tap(page, 'button[aria-label="Zoom slide"]')
  await expect.poll(() => slide.attribute('tabindex')).toBeNull()
}

/** The controls a finger works, each set opening on the page it starts from. */
export const TOUCHED = [
  { address: PAGE, name: 'playback', run: (page: Page) => touchPlayback(page) },
  { address: PAGE, name: 'seeking', run: (page: Page) => touchSeeks(page) },
  {
    address: `${PAGE}#t=${RECORDING.slides[2]![0]! + 1}`,
    name: 'slide and transcript',
    run: async (page: Page) => {
      await touchSlide(page)
      await touchTools(page)
    }
  }
]

/** Mute, Copy link, and the transcript behind More, a line of it, and its Close. */
async function touchTools(page: Page): Promise<void> {
  await tap(page, '.tm-talk-bar-more')
  await tap(page, '.tm-talk-more button[aria-label="Mute audio"]')
  await expect.poll(() => page.locator('audio').evaluate(player => (player as HTMLAudioElement).muted)).toBe(true)
  await tap(page, '.tm-talk-more button[aria-label="Unmute audio"]')
  await expect.poll(() => page.locator('audio').evaluate(player => (player as HTMLAudioElement).muted)).toBe(false)
  await tap(page, '.tm-talk-more button[aria-label="Copy link"]')
  await expect
    .poll(() =>
      page
        .locator('.tm-talk-more .tm-talk-share')
        .evaluate(share => share.textContent + (share.querySelector('input')?.value ?? ''))
    )
    .toContain('#t=')
  await tap(page, '.tm-talk-more .tm-talk-bar-transcript')
  const line = '.tm-talk-tslide-on button.tm-talk-tbeat'
  await expect.poll(page.locator(line).visible).toBe(true)
  const before = await moment(page)
  await tap(page, line, 1)
  await expect.poll(() => moment(page)).toBeGreaterThan(before!)
  await tap(page, '.tm-talk-sheet button[aria-label="Close transcript"]')
  await expect.poll(page.locator('.tm-talk-sheet').visible).toBe(false)
}
