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

/** Each beat stays on the recording's time axis, regardless of the size of its button. */
async function beatMarkers(blocks: Locator): Promise<void> {
  const { length, positions } = await blocks.evaluateAll(buttons => {
    const field    = buttons[0]!.parentElement!
    const vertical = field.classList.contains('tm-talk-vfield')
    const axis     = vertical ? 'top' : 'left'
    const size     = vertical ? 'height' : 'width'
    const bounds   = field.getBoundingClientRect()
    const centers  = buttons.flatMap(button =>
      [...button.querySelectorAll('.tm-talk-ttick, .tm-talk-vtick')].map(tick => {
        const box = tick.getBoundingClientRect()
        return box[axis] + box[size] / 2 - bounds[axis]
      }))
    return { length: bounds[size], positions: centers }
  })
  const beats = RECORDING.slides.flatMap(slide => slide.slice(1))
  expect(positions).toHaveLength(beats.length)
  for (const [index, at] of beats.entries()) {
    expect(Math.abs(positions[index]! - length * at / RECORDING.duration), `Beat at ${at}s`).toBeLessThan(1)
  }
}

/** Each slide number stays visible in a separate pointer target on either timeline. */
export async function chapterTargets(blocks: Locator): Promise<void> {
  await expect(blocks).toHaveCount(RECORDING.slides.length)
  await beatMarkers(blocks)
  const targets = await blocks.evaluateAll(buttons => buttons.map(button => {
    const { bottom, height, left, right, top, width } = button.getBoundingClientRect()
    const label = button.querySelector('.tm-talk-tbn, .tm-talk-vbn')!
    return { bottom, height, left, number: label.textContent, right, top, visible: label.getBoundingClientRect().width > 0, width }
  }))
  for (const [index, target] of targets.entries()) {
    expect(target.visible).toBe(true)
    expect(target.number).toBe(String(index + 1).padStart(2, '0'))
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(24)
    const overlaps = targets.slice(index + 1).filter(other =>
      target.left < other.right && target.right > other.left && target.top < other.bottom && target.bottom > other.top)
    expect(overlaps).toEqual([])
  }
}

/** The active tick meets the playhead at the second beat of slide 03, clear of its number. */
export async function railBeat(page: Page): Promise<void> {
  const at     = RECORDING.slides[2]![1]!
  const rail   = page.locator('.tm-talk-tfield:visible, .tm-talk-vfield:visible')
  const slider = rail.getByRole('slider')
  await slider.focus()
  await seekKey(page, ']', RECORDING.slides[1]![0]!)
  await seekKey(page, ']', RECORDING.slides[2]![0]!)
  await seekKey(page, '2', at)
  await expect(slider).toHaveAttribute('aria-valuenow', String(at))
  await expect(rail.locator('[aria-current] :is(.tm-talk-tbn, .tm-talk-vbn)')).toHaveText('03')
  await expect(rail.locator('.tm-talk-ttick-on, .tm-talk-vtick-on')).toBeVisible()
  await expect.poll(() => rail.evaluate((field, fraction) => {
    const vertical = field.classList.contains('tm-talk-vfield')
    const start    = vertical ? 'top' : 'left'
    const end      = vertical ? 'bottom' : 'right'
    const size     = vertical ? 'height' : 'width'
    const bounds   = field.getBoundingClientRect()
    const head     = field.querySelector('[role="slider"]')!.getBoundingClientRect()
    const tick     = field.querySelector('.tm-talk-ttick-on, .tm-talk-vtick-on')!.getBoundingClientRect()
    const button   = field.querySelector('[aria-current]')!
    const target   = button.getBoundingClientRect()
    const label    = button.querySelector('.tm-talk-tbn, .tm-talk-vbn')!.getBoundingClientRect()
    const center   = head[start] + head[size] / 2
    return {
      aligned : Math.abs(tick[start] + tick[size] / 2 - center) < 1,
      clear   : label[end] <= Math.min(head[start], tick[start]) || label[start] >= Math.max(head[end], tick[end]),
      inside  : label[size] > 0 && label[start] >= target[start] && label[end] <= target[end],
      onTime  : Math.abs(center - bounds[start] - bounds[size] * fraction) < 1
    }
  }, at / RECORDING.duration)).toEqual({ aligned: true, clear: true, inside: true, onTime: true })
}

/** Zoom hands the arrows to the slide immediately and returns focus when the slide fits. */
export async function panSlide(page: Page, browser: string): Promise<void> {
  const slide = page.getByRole('region', { exact: true, name: 'Slide' })
  const zoom  = page.getByRole('button', { name: 'Zoom slide' })
  expect(await slide.evaluate(frame => frame.scrollWidth)).toBeLessThanOrEqual(390)
  await zoom.press('Enter')
  await expect(slide).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => slide.evaluate(frame => frame.scrollLeft)).toBeGreaterThan(0)
  await page.keyboard.press(nextFocus(browser))
  await expect(zoom).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(slide).not.toHaveAttribute('tabindex')
  await expect(zoom).toBeFocused()
}

async function edgeTip(page: Page, tape: Locator, x: number): Promise<void> {
  await tape.hover({ position: { x, y: 8 } })
  const tip = page.locator('.tm-talk-ttip')
  await expect(tip).toBeVisible()
  const bounds = (await tip.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
}

export async function tapeEdges(page: Page): Promise<void> {
  const tape = page.locator('.tm-talk-tfield')
  const box  = (await tape.boundingBox())!
  await edgeTip(page, tape, 1)
  await edgeTip(page, tape, box.width - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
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
