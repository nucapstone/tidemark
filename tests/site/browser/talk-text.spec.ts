import { describe, expect } from 'vitest'

import { SLIDES } from '../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { opened, test } from '../common/browser/fixtures.ts'
import { crossings } from '../common/browser/letters.ts'
import { PAGE } from '../common/browser/talk-layout.ts'
import { stageRecording } from '../common/browser/talk-master.ts'
import { playhead } from '../common/browser/talk.ts'

/** A line of the proof's drawing, at `x` and `y` in its own pixels. */
interface Line {
  said: string
  opacity?: number
  x?: number
  y?: number
}

const AVAILABLE = stageRecording()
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

/** Slide 5's two lines, each case setting them so that their boxes cross. */
const FIRST = 'published water level'
const SECOND = 'Treat NOAA and USGS gauges as truth'
const FOUND = [`${FIRST} | ${SECOND}`]
const PAIRS: { found: string[]; name: string; words: Line[] }[] = [
  { found: FOUND, name: 'a line set into the next', words: [{ said: FIRST }, { said: SECOND, y: 112 }] },
  { found: FOUND, name: 'a line run into another', words: [{ said: FIRST }, { said: SECOND, x: 200 }] },
  { found: [], name: 'lines set close whose letters stay apart', words: [{ said: FIRST }, { said: SECOND, y: 144 }] },
  { found: [], name: 'a line drawn twice in one place', words: [{ said: FIRST }, { said: FIRST }] },
  { found: FOUND, name: 'a line under a dimmed one', words: [{ said: FIRST }, { opacity: 0.25, said: SECOND }] },
  { found: [], name: 'a line under a faint one', words: [{ said: FIRST }, { opacity: 0.2, said: SECOND }] },
  {
    found: [],
    name: 'lines past the frame',
    words: [
      { said: FIRST, y: 420 },
      { said: SECOND, y: 432 }
    ]
  }
]

describe('the measure of crossing letters', () => {
  test.for(PAIRS)('judges $name', async ({ found, words }, { page }) => {
    await opened(page, PAGE, 1440)
    const boxed = await page.evaluate(async lines => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.id = 'proof'
      svg.setAttribute('style', 'display:block;width:900px;height:300px;font:40px var(--vp-font-family-base)')
      const [a, b] = lines.map(({ opacity = 1, said, x = 20, y = 100 }) => {
        const text = document.createElementNS(svg.namespaceURI, 'text') as SVGTextElement
        text.setAttribute('x', String(x))
        text.setAttribute('y', String(y))
        const span = document.createElementNS(svg.namespaceURI, 'tspan')
        span.textContent = said
        span.setAttribute('opacity', String(opacity))
        text.append(span)
        svg.append(text)
        return text
      })
      document.body.prepend(svg)
      a!.getBoundingClientRect()
      await document.fonts.ready
      const one = a!.getBoundingClientRect()
      const two = b!.getBoundingClientRect()
      return Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 2
    }, words)
    expect(boxed).toBe(true)
    expect(await crossings(page, '#proof')).toStrictEqual(found)
  })
})

describe.skipIf(!AVAILABLE)('the talk’s slides', () => {
  test.for(BEATS)('sets no text of slide $slide over another at beat $beat', async ({ at, beat, slide }, { page }) => {
    await opened(page, `${PAGE}#t=${at}`, 1440)
    await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(Number(at), 1)
    await expect.poll(() => page.locator(SLIDE).attribute('aria-label')).toBe(SLIDES[slide - 1]!.slide.name)
    await expect.poll(page.locator('.tm-talk-beatno').text).toContain(`BEAT ${String(beat).padStart(2, '0')} /`)
    await expect.poll(page.locator(`${SLIDE} text`).count).toBeGreaterThan(0)
    expect(await crossings(page, SLIDE)).toStrictEqual([])
  })
})
