import { describe, expect } from 'vitest'

import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { opened, test } from '../common/browser/fixtures.ts'
import type { Page } from '../common/browser/page.ts'
import { PAGE } from '../common/browser/talk-layout.ts'
import { stageRecording } from '../common/browser/talk-master.ts'
import { inTurn } from '../common/browser/talk-routes.ts'
import { loaded } from '../common/browser/talk.ts'

// Beside the slide at 1280 px, some captions are longer than their room.
const CASES = [390, 768, 1280, 1920].flatMap(width =>
  ['light', 'dark'].map(scheme => ({ atLeast: width === 1280 ? 1 : 0, scheme, width }))
)

/**
 * Measures, in the page, the playhead's portrait at the end of the recording:
 * how far it passes the timeline, how far the page scrolls sideways, and each
 * of the row's buttons it touches, counting the ring around it.
 */
function portraitAtEnd() {
  const medallion = document.querySelector('.tm-talk-tnow .tm-talk-medallion')!
  const face = medallion.getBoundingClientRect()
  const ring = Number(getComputedStyle(medallion).boxShadow.split(' ').at(-1)!.replace('px', ''))
  const tracks = document.querySelector('.tm-talk-tracks')!
  return {
    past: Math.max(0, face.right - tracks.getBoundingClientRect().right),
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    touched: [...document.querySelectorAll('.tm-talk-bar button')]
      .filter(button => !tracks.contains(button))
      .filter(button => {
        const box = button.getBoundingClientRect()
        return (
          box.width > 0 &&
          box.left < face.right + ring &&
          box.right > face.left - ring &&
          box.top < face.bottom + ring &&
          box.bottom > face.top - ring
        )
      })
      .map(button => button.textContent.trim() || button.getAttribute('aria-label'))
  }
}

/**
 * Seeks, in the page, to just before `next`, or the recording's end without
 * one, and reads whether the caption scrolls there and whether part of a line
 * shows under its speaker's heading.
 */
async function captionBefore(audio: Element, next: number | null) {
  const player = audio as HTMLAudioElement
  const seeked = new Promise(resolve => {
    player.addEventListener('seeked', resolve, { once: true })
  })
  player.currentTime = (next ?? player.duration) - 0.05
  await seeked
  await new Promise(resolve => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve)
    })
  })
  const caption = document.querySelector('.tm-talk-caption')!
  const box = caption.getBoundingClientRect()
  const range = document.createRange()
  range.selectNodeContents(caption)
  return {
    cut: [...range.getClientRects()].some(line => line.top < box.top - 1 && line.bottom > box.top + 1),
    scrolled: caption.scrollTop > 0
  }
}

/** Reads the caption at the last moment of every beat, one call to a beat. */
async function everyCaption(page: Page) {
  const beats = RECORDING.slides.flatMap((starts, slide) =>
    starts.map((at, beat) => ({ at, name: `${slide + 1}.${beat + 1}` }))
  )
  const cut: string[] = []
  let scrolled = 0
  await inTurn([...beats.entries()], async ([index, { name }]) => {
    const seen = await page.locator('audio').evaluate(captionBefore, beats[index + 1]?.at ?? null)
    if (seen.cut) cut.push(name)
    if (seen.scrolled) scrolled += 1
  })
  return { cut, scrolled }
}

describe.skipIf(!stageRecording()).for(CASES)(
  'the talk’s edges at $width px in $scheme',
  ({ atLeast, scheme, width }) => {
    test('keep the playhead’s portrait within the timeline at the end', async ({ page }) => {
      await opened(page, PAGE, width, { scheme })
      await loaded(page)
      await page.locator('audio').evaluate(audio => {
        const player = audio as HTMLAudioElement
        player.currentTime = player.duration
      })
      const slider = page.locator('[role="slider"][aria-label="Seek recording"]')
      await expect
        .poll(async () => Number(await slider.attribute('aria-valuenow')))
        .toBeGreaterThan(Number(await slider.attribute('aria-valuemax')) - 1)
      await expect.poll(() => page.evaluate(portraitAtEnd)).toEqual({ past: 0, sideways: 0, touched: [] })
    })

    test('show no part of a caption’s line under the speaker’s heading', { timeout: 60_000 }, async ({ page }) => {
      await opened(page, PAGE, width, { scheme })
      await loaded(page)
      const { cut, scrolled } = await everyCaption(page)
      expect(cut).toEqual([])
      expect(scrolled).toBeGreaterThanOrEqual(atLeast)
    })
  }
)
