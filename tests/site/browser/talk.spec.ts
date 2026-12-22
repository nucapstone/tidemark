import { describe, expect, inject } from 'vitest'

import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { lineAt } from '../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { audit, opened, test } from '../common/browser/fixtures.ts'
import { inkOffset } from '../common/browser/ink.ts'
import {
  chapterButton,
  chosen,
  datumChain,
  dragOutside,
  keyboardChapter,
  loaded,
  moment,
  panSlide,
  played,
  playhead,
  playbackKeys,
  recordingTracks,
  sliderKeys,
  stageRecording,
  tapeEdges
} from '../common/browser/talk.ts'
import {
  buttonName,
  chapterTargets,
  collisions,
  dragToClosing,
  narration,
  pauseAcrossBeat,
  railBeat,
  wideStage
} from '../common/browser/talk-layout.ts'

const PAGE = '/background/talk'
const AVAILABLE = stageRecording()
const OPEN = 'button[aria-label="Open transcript"]'
const SHEET = 'section[aria-label="Transcript"]'
const LINES = `${SHEET} button.tm-talk-tbeat`
const READERS = RECORDING.slides[1]![0]!
const MEASURE = RECORDING.slides[2]![0]!
const CLOSING = RECORDING.slides[12]![0]!
const FIGURE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'
const SPEAKER = 'figure .tk-corner .tk-label text'
const CHIPS = [
  { chip: '.tm-talk-fact', text: '.tm-talk-fkey' },
  { chip: '.tm-talk-fact', text: '.tm-talk-fval' },
  { chip: '.tm-talk-linked-tag', text: 'span:not(.tm-talk-fdot)' },
  { chip: '.tm-talk-linked button', text: 'span' },
  { chip: '.tm-talk-bar-transcript', text: 'span' },
  { chip: '.tm-talk-step:not(:disabled)', text: 'span' },
  { chip: '.tm-talk-index-step', text: 'span' },
  { chip: '.vp-doc table code' },
  { chip: '.tm-talk-sheet-head button', text: 'span' }
]
const ZOOM = { chip: '.tm-talk-zoom', text: 'span' }
const TIPS = [
  { field: '.tm-talk-tfield', tip: '.tm-talk-ttip', width: 390 },
  { field: '.tm-talk-vfield', tip: '.tm-talk-vtip', width: 1440 }
]

if (!AVAILABLE) {
  console.warn(
    `${process.env.GITHUB_ACTIONS ? '::warning title=Talk playback untested::' : ''}Skipping talk playback and seeking. Set TIDEMARK_TALK_MASTER to the pinned master.`
  )
}

test('shows the compact horizontal tape above a full-width stage on a 390 px phone with no overflow', async ({
  page
}) => {
  await opened(page, PAGE, 390)
  await expect.poll(page.locator('.tm-talk-tape').visible).toBe(true)
  await expect.poll(() => buttonName(page, '.tm-talk-play')).toBe('Play 0:00 / 9:59')
  await expect.poll(page.locator('.tm-talk-rail').visible).toBe(false)
  const bar = await page.locator('.tm-talk-tape').boundingBox()
  const stage = await page.locator('.tm-talk-stage').boundingBox()
  expect(bar.y + bar.height).toBeLessThanOrEqual(stage.y + 2)
  expect(stage.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('pans the slide with the keyboard and keeps numbered targets and both edge tips on the phone', async ({
  page
}) => {
  await opened(page, PAGE, 390)
  await panSlide(page)
  await chapterTargets(page.locator('.tm-talk-tblock'))
  await railBeat(page, 390)
  await tapeEdges(page)
})

test('leaves sidebar keys alone, ignores held toggles, and pauses on a second immediate press', async ({ page }) => {
  await opened(page, PAGE, 1280)
  await playbackKeys(page)
})

test('reports a failed recording and releases the pause button', async ({ page }) => {
  await page.command('Network.enable')
  await page.command('Network.setBlockedURLs', { urls: [`*/${RECORDING.file}`] })
  await opened(page, PAGE, 1280)
  const play = page.locator('.tm-talk-play')
  await play.click()
  await expect.poll(page.locator('.tm-talk [role="alert"]').text).toContain('could not play')
  await expect.poll(() => play.attribute('aria-pressed')).toBe('false')
  await expect.poll(async () => (await playhead(page)).paused).toBe(true)
})

for (const width of [768, 960, 1023, 1024, 1279]) {
  test(`shows one chapter readout at ${width} px`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect
      .poll(() =>
        page
          .locator('.tm-talk-counter')
          .evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.textContent))
      )
      .toEqual(['PLATE 01 / 13 · PART I · THE QUESTION'])
    await expect.poll(page.locator('.tm-talk-zoom').visible).toBe(false)
    await expect.poll(page.locator('.tm-talk-tape').visible).toBe(true)
    await expect.poll(page.locator('.tm-talk-rail').visible).toBe(false)
    await expect.poll(page.locator('.VPDoc .aside').count).toBe(0)
    await chapterTargets(page.locator('.tm-talk-tblock'))
    await railBeat(page, width)
  })
}

for (const width of [1280, 1920] as const) {
  test(`sets the vertical three-lane rail left of the wide stage at ${width} px with no On This Page column`, async ({
    page
  }) => {
    await opened(page, PAGE, width)
    await wideStage(page)
    await chapterTargets(page.locator('.tm-talk-vblock'))
    await railBeat(page, width)
  })
}

test('keeps the rail under a drag to 571 seconds as captions change', async ({ page }) => {
  await opened(page, PAGE, 1280)
  await dragToClosing(page)
})

for (const { field, tip, width } of TIPS) {
  test(`centers the capitals of each kind of chip at ${width} px`, async ({ page }) => {
    await opened(page, PAGE, width)
    await page.command('Emulation.setDeviceMetricsOverride', {
      deviceScaleFactor: 4,
      height: 900,
      mobile: false,
      width
    })
    await page.locator('.tm-talk-fk-place').click()
    await page.locator(OPEN).click()
    const offsets: [string, number][] = []
    for (const chip of width < 768 ? [...CHIPS, ZOOM] : CHIPS) {
      offsets.push([`${chip.chip} ${chip.text ?? ''}`, await inkOffset(page, chip)])
    }
    await page.locator(field).scroll()
    await page.locator(field).hover()
    offsets.push([tip, await inkOffset(page, { chip: tip, text: '.tm-talk-ttip-tc' })])
    expect(offsets.filter(([, offset]) => Math.abs(offset) > 0.5)).toEqual([])
  })
}

for (const width of [390, 768, 1024, 1440, 1920]) {
  test(`keeps the talk's controls apart and inside it at ${width} px`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect.poll(() => collisions(page)).toEqual([])
    await page.locator('.tm-talk-fk-place').click()
    await expect.poll(page.locator('.tm-talk-linked-tag').visible).toBe(true)
    await expect.poll(() => collisions(page)).toEqual([])
  })
}

test('exposes the speaker and narration once alongside timestamp controls', async ({ page }) => {
  await opened(page, PAGE, 390)
  await narration(page)
})

for (const scheme of ['light', 'dark'] as const) {
  for (const width of [390, 767, 768, 960, 1024, 1279, 1280, 1920]) {
    test.concurrent(`keeps the datum chain accessible at ${width} px in ${scheme} mode`, async ({
      expect: check,
      page
    }) => {
      await opened(page, PAGE, width, { scheme })
      await datumChain(page, width, check)
    })
  }
}

for (const width of [390, 1920] as const) {
  describe(`at ${width} px`, () => {
    test("offers the recording and both tracks from the site's own origin", async ({ page }) => {
      await opened(page, PAGE, width)
      await recordingTracks(page, inject('site').origin)
    })

    test('keeps the page within the window and passes its accessibility checks', async ({ page }) => {
      await opened(page, PAGE, width)
      await page.locator('.tm-talk-fk-team').click()
      await expect.poll(page.locator('.tm-talk-highlight').count).toBe(3)
      await page.locator(OPEN).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      const violations = await audit(page)
      expect(violations.map(rule => rule.id)).toEqual([])
    })
  })

  if (!AVAILABLE) continue

  describe(`at ${width} px, playback`, () => {
    test('keeps Pause under the pointer across the datum chain beat', async ({ page }) => {
      const at = RECORDING.slides[6]![2]!
      await opened(page, `${PAGE}#t=${at - 2}`, width)
      await loaded(page)
      await pauseAcrossBeat(page)
    })

    test('starts the full recording on the site', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const { duration, src } = await played(page)
      expect(new URL(src).origin).toBe(inject('site').origin)
      expect(duration).toBeCloseTo(RECORDING.duration, 0)
      await expect.poll(async () => (await playhead(page)).time).toBeGreaterThan(0)
    })
  })

  describe(`at ${width} px, by chapter and beat`, () => {
    test('seeks to a chapter and sets the moment in the address', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3, width)
      await expect.poll(() => moment(page)).toBe(MEASURE)
      expect((await playhead(page)).time).toBeGreaterThanOrEqual(MEASURE - 0.01)
      await page.locator('audio').evaluate(audio => {
        ;(audio as HTMLAudioElement).pause()
      })
      const figure = page.locator(FIGURE)
      await expect.poll(() => figure.attribute('aria-label')).toBe('One number, read two ways')
      await expect.poll(page.locator(SPEAKER).text).toBe('Emma')
    })

    test('draws the figure at the beat of the moment and cross-highlights fact tokens', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3, width)
      await expect.poll(() => moment(page)).toBeCloseTo(MEASURE, 0)
      await page.locator('button[aria-label="Next beat"]').click()
      const beat = 1
      const parts = await page.locator(FIGURE).evaluate(svg => {
        const timed = svg.querySelectorAll<SVGElement>('[data-at]:not([data-until])')
        return [...timed].map(part => [Number(part.dataset['at']), part.classList.contains('on')] as const)
      })
      expect(parts.length).toBeGreaterThan(0)
      expect(parts.filter(([at, on]) => on !== at <= beat)).toEqual([])
      const firstFact = page.locator('button.tm-talk-fact')
      await firstFact.click()
      await expect.poll(() => firstFact.attribute('aria-pressed')).toBe('true')
      await expect.poll(page.locator('.tm-talk-highlight').text).toBe("sensor's height on NAVD88")
    })
  })

  describe(`at ${width} px, keyboard navigation`, () => {
    test('plays only the chapter selected with the keyboard and stops at its voice boundary', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await keyboardChapter(page, width, READERS)
    })

    test('seeks with the slider independently of beat shortcuts', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await sliderKeys(page, width)
    })
  })

  describe(`at ${width} px, pointer scrubbing`, () => {
    test('commits only on release and keeps the next Enter activation after a captured drag', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.locator('audio').evaluate(audio => {
        ;(audio as HTMLAudioElement).muted = true
      })
      const chapter = chapterButton(page, width, 2)
      const release = await dragOutside(page, chapter, width)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(RECORDING.duration / 2, -1)
      expect(await page.evaluate(() => location.hash)).toBe('')
      await release()
      await expect.poll(() => moment(page)).toBeCloseTo(RECORDING.duration / 2, -1)
      expect((await playhead(page)).paused).toBe(true)
      await chapter.focus()
      await page.press('Enter')
      await expect.poll(() => moment(page)).toBe(READERS)
      await expect.poll(async () => (await playhead(page)).paused).toBe(false)
    })
  })

  describe(`at ${width} px, transcript`, () => {
    test('reveals the closing chapter on pointer open, seeks by line, and returns focus on close', async ({ page }) => {
      await opened(page, `${PAGE}#t=${CLOSING}`, width)
      await loaded(page)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(CLOSING, 2)
      await expect.poll(page.locator('.tm-talk-caption').text).toContain("crew's job,")
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await expect.poll(page.locator(SPEAKER).text).toBe('James')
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
    })

    test('marks the line spanning a beat at 304 seconds and follows keyboard transcript jumps', async ({ page }) => {
      await opened(page, `${PAGE}#t=304`, width)
      await loaded(page)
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
      await expect.poll(page.locator(OPEN).focused).toBe(true)
    })
  })
}
