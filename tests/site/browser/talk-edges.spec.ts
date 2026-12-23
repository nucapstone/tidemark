import { describe, expect } from 'vitest'

import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { opened, test } from '../common/browser/fixtures.ts'
import { PAGE } from '../common/browser/talk-layout.ts'
import { loaded } from '../common/browser/talk.ts'

const CASES = [390, 768, 1280, 1920].flatMap(width => ['light', 'dark'].map(scheme => ({ scheme, width })))

/**
 * Measures, in the page, the playhead's portrait at the end of the recording:
 * how far it passes the timeline, how far the page scrolls sideways, and each
 * of the row's buttons it touches, counting the ring around it.
 */
function portraitAtEnd() {
  const medallion = document.querySelector('.tm-talk-tnow .tm-talk-medallion')!
  const face = medallion.getBoundingClientRect()
  const ring = Number.parseFloat(getComputedStyle(medallion).boxShadow.split(' ').at(-1)!)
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
 * Seeks, in the page, to the last moment of every beat and names each one whose
 * caption shows part of a line under its speaker's heading.
 */
async function cutCaptions(audio: Element, slides: readonly (readonly number[])[]) {
  const player = audio as HTMLAudioElement
  const painted = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const starts = slides.flatMap((beats, slide) => beats.map((at, beat) => ({ at, name: `${slide + 1}.${beat + 1}` })))
  const cut: string[] = []
  let scrolled = 0
  for (const [index, { name }] of starts.entries()) {
    const seeked = new Promise(resolve => {
      player.addEventListener('seeked', resolve, { once: true })
    })
    player.currentTime = (starts[index + 1]?.at ?? player.duration) - 0.05
    await seeked
    await painted()
    const caption = document.querySelector('.tm-talk-caption')!
    const box = caption.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(caption)
    if (caption.scrollTop > 0) scrolled += 1
    if ([...range.getClientRects()].some(line => line.top < box.top - 1 && line.bottom > box.top + 1)) cut.push(name)
  }
  return { cut, scrolled }
}

describe.for(CASES)('the talk’s edges at $width px in $scheme', ({ scheme, width }) => {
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
    const { cut, scrolled } = await page.locator('audio').evaluate(cutCaptions, RECORDING.slides)
    expect(cut).toEqual([])
    // Beside the slide at 1280 px, some captions are longer than their room.
    if (width === 1280) expect(scrolled).toBeGreaterThan(0)
  })
})
