import { describe, expect, inject } from 'vitest'

import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { lineAt } from '../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { audit, opened, test } from '../common/browser/fixtures.ts'
import {
  chapterButton,
  chosen,
  datumChain,
  dragOutside,
  firstPress,
  keyboardChapter,
  loaded,
  moment,
  panSlide,
  played,
  playhead,
  playbackKeys,
  recordingTracks,
  sliderKeys,
  slideNumber,
  stageRecording,
  tapeEdges,
  TIMELINE
} from '../common/browser/talk.ts'
import {
  buttonName,
  chapterTargets,
  dragToClosing,
  longCaption,
  narration,
  OPEN,
  PAGE,
  pauseAcrossBeat,
  trackBeat,
  unfolded,
  wideStage
} from '../common/browser/talk-layout.ts'

const AVAILABLE = stageRecording()
const SHEET = 'section[aria-label="Transcript"]'
const LINES = `${SHEET} button.tm-talk-tbeat`
const READERS = RECORDING.slides[1]![0]!
const MEASURE = RECORDING.slides[2]![0]!
const CLOSING = RECORDING.slides[12]![0]!
const FIGURE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'
const SPEAKER = 'figure .tk-corner .tk-label text'
if (!AVAILABLE) {
  console.warn(
    `${process.env.GITHUB_ACTIONS ? '::warning title=Talk playback untested::' : ''}Skipping talk playback and seeking. Set TIDEMARK_TALK_MASTER to the pinned master.`
  )
}

test('sets the stage over its controls on a 390 px phone with no overflow', async ({ page }) => {
  await opened(page, PAGE, 390)
  await expect.poll(page.locator(TIMELINE).visible).toBe(true)
  await expect.poll(() => buttonName(page, '.tm-talk-play')).toBe('Play 0:00 / 9:59')
  const bar = await page.locator('.tm-talk-bar').boundingBox()
  const stage = await page.locator('.tm-talk-stage').boundingBox()
  expect(stage.y + stage.height).toBeLessThanOrEqual(bar.y)
  expect(stage.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('pans the slide with the keyboard and keeps numbered targets and both edge tips on the phone', async ({
  page
}) => {
  await opened(page, PAGE, 390)
  await panSlide(page)
  await chapterTargets(page)
  await trackBeat(page, 390)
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
  test(`keeps one timeline and no On This Page column at ${width} px`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect.poll(page.locator(TIMELINE).visible).toBe(true)
    await expect.poll(page.locator('.VPDoc .aside').count).toBe(0)
    await chapterTargets(page)
    await trackBeat(page, width)
  })
}

for (const width of [1280, 1920] as const) {
  test(`sets the words beside the slide over one row at ${width} px`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect.poll(page.locator('.VPDoc .aside').count).toBe(0)
    await wideStage(page)
    await chapterTargets(page)
    await trackBeat(page, width)
  })
}

test('keeps the timeline under a drag to 571 seconds as captions change', async ({ page }) => {
  await opened(page, PAGE, 1280)
  await dragToClosing(page)
})

test.skipIf(!AVAILABLE)('scrolls a long caption to the words being said over a still row', async ({ page }) => {
  await opened(page, `${PAGE}#t=455`, 1280)
  await loaded(page)
  await longCaption(page, 473)
})

test.skipIf(!AVAILABLE)('draws bars over every part before the playhead after a jump', async ({ page }) => {
  await opened(page, PAGE, 1280)
  for (const slide of [11, 4]) {
    const at = RECORDING.slides[slide - 1]![0]!
    await slideNumber(page, slide).click()
    await expect.poll(() => page.locator(`${TIMELINE} [role="slider"]`).attribute('aria-valuenow')).toBe(String(at))
    await expect
      .poll(
        () =>
          page.locator('.tm-talk-lines').evaluate(
            (drawing, end) => {
              const hue = (node: Element): string => [...node.classList].find(each => each.startsWith('tm-talk-hue-'))!
              const bars = [...drawing.querySelectorAll('.tm-talk-voiced')].flatMap(path =>
                [...(path.getAttribute('d') ?? '').matchAll(/M([\d.]+)/gu)].map(found => ({
                  hue: hue(path),
                  x: Number(found[1])
                }))
              )
              const parts = [...drawing.querySelectorAll('.tm-talk-ahead')].map(line => ({
                from: Number(line.getAttribute('x1')) - 1.5,
                hue: hue(line),
                to: Number(line.getAttribute('x2')) + 1.5
              }))
              const within = (bar: (typeof bars)[number], part: (typeof parts)[number]): boolean =>
                bar.hue === part.hue && bar.x >= part.from && bar.x <= part.to
              return {
                ahead: bars.filter(bar => bar.x > end + 0.1).length,
                bare: parts.filter(part => part.to <= end + 0.1 && !bars.some(bar => within(bar, part))).length,
                stray: bars.filter(bar => !parts.some(part => within(bar, part))).length
              }
            },
            (at / RECORDING.duration) * 1000
          ),
        { timeout: 20_000 }
      )
      .toEqual({ ahead: 0, bare: 0, stray: 0 })
  }
})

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
      await unfolded(page, width)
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

    test('starts the first press where the sound begins and clears its waiting state', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await firstPress(page)
    })

    test('sounds at the first press while the whole recording is still being read', async ({ page }) => {
      // Pauses the tracks' own read of the file and never resumes it, leaving the player's requests alone.
      await page.command('Fetch.enable', { patterns: [{ resourceType: 'Fetch', urlPattern: `*/${RECORDING.file}` }] })
      await opened(page, PAGE, width)
      await loaded(page)
      await page.locator('.tm-talk-play').click()
      await expect.poll(async () => (await playhead(page)).time).toBeGreaterThan(1)
      const sound = await page.locator('audio').evaluate(player => {
        const { muted, paused, volume } = player as HTMLAudioElement
        return { muted, paused, volume }
      })
      expect(sound).toEqual({ muted: false, paused: false, volume: 1 })
    })

    test('starts the full recording on the site', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      // A press first, since a browser may refuse a script’s own play before any.
      await page.locator('.tm-talk-play').click()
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
      await chosen(page, 3)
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
      await chosen(page, 3)
      await expect.poll(() => moment(page)).toBeCloseTo(MEASURE, 0)
      await page.locator('button[aria-label="Next beat"]').click()
      const drawn = () =>
        page
          .locator(FIGURE)
          .evaluate(svg =>
            [...svg.querySelectorAll('text')]
              .filter(text => text.checkVisibility({ opacityProperty: true }))
              .map(text => text.textContent)
          )
      // The survey's beat draws the datum and z, and nothing yet of SWOT's h or the bar.
      await expect.poll(drawn).toEqual(expect.arrayContaining(['NAVD 88', 'z']))
      const words = await drawn()
      expect(words).not.toContain('h')
      expect(words).not.toContain('z ± 5 cm')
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
      await keyboardChapter(page, READERS)
    })

    test('seeks with the slider independently of beat shortcuts', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await sliderKeys(page)
    })
  })

  describe(`at ${width} px, pointer scrubbing`, () => {
    test('commits only on release and keeps the next Enter activation after a captured drag', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.locator('audio').evaluate(audio => {
        ;(audio as HTMLAudioElement).muted = true
      })
      const chapter = chapterButton(page, 2)
      const release = await dragOutside(page, chapter)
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
      // Below 60rem the trigger sits in the closed More panel, so focus returns to More.
      await expect.poll(page.locator(width < 960 ? '.tm-talk-bar-more' : OPEN).focused).toBe(true)
    })
  })
}
