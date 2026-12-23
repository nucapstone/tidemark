import { describe, expect } from 'vitest'

import { SLIDES } from '../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { opened, test } from '../common/browser/fixtures.ts'
import { playhead, stageRecording } from '../common/browser/talk.ts'

const AVAILABLE = stageRecording()
const PAGE = '/background/talk'
const SLIDE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'
if (!AVAILABLE) {
  console.warn(
    `${process.env.GITHUB_ACTIONS ? '::warning title=Talk text untested::' : ''}Skipping the talk’s text overlap checks. Set TIDEMARK_TALK_MASTER to the pinned master.`
  )
}

/**
 * Every beat of every slide, each with the second on the recording just before
 * it ends.
 */
const BEATS = RECORDING.slides.flatMap((beats, index) =>
  beats.map((_, beat) => {
    const next = beats[beat + 1] ?? RECORDING.slides[index + 1]?.[0] ?? RECORDING.duration
    return { at: (next - 0.1).toFixed(2), beat: beat + 1, slide: index + 1 }
  })
)

/**
 * Every pair of shown texts under `selector` whose boxes cross, read in the
 * page, so it closes over nothing outside itself.
 */
function collisions(selector: string): string[] {
  const shown = [...document.querySelectorAll<SVGTextElement>(`${selector} text`)].filter(text => {
    let opacity = 1
    for (let part: Element | null = text; part; part = part.parentElement) {
      opacity *= Number(getComputedStyle(part).opacity)
    }
    return opacity > 0.2 && text.textContent.trim() !== ''
  })
  const boxes = shown.map(text => ({ box: text.getBoundingClientRect(), words: text.textContent }))
  return boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap(b => {
      const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
      const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
      return across > 2 && down > 2 ? [`${a.words} | ${b.words}`] : []
    })
  )
}

describe.skipIf(!AVAILABLE)('the talk’s slides', () => {
  test.for(BEATS)('sets no text of slide $slide over another at beat $beat', async ({ at, beat, slide }, { page }) => {
    await opened(page, `${PAGE}#t=${at}`, 1440)
    await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(Number(at), 1)
    await expect.poll(() => page.locator(SLIDE).attribute('aria-label')).toBe(SLIDES[slide - 1]!.slide.name)
    await expect.poll(page.locator('.tm-talk-beatno').text).toContain(`BEAT ${String(beat).padStart(2, '0')} /`)
    await expect.poll(page.locator(`${SLIDE} text`).count).toBeGreaterThan(0)
    const hits = await page.evaluate(collisions, SLIDE)
    expect(hits).toStrictEqual([])
  })
})
