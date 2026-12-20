import { hash }                     from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

import { AxeBuilder }        from '@axe-core/playwright'
import { expect } from '@playwright/test'

import { RECORDING }      from '../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { heldIn, lineAt }         from '../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { FOLDER, TRACKS } from '../../../docs/.vitepress/lib/shared/talk/tracks.ts'
import { opened, test }   from '../common/browser/fixtures.ts'
import { FILE, chosen, dragOutside, edgeTip, loaded, nextFocus, played, playhead, seekKey, timelineScope } from '../common/browser/talk.ts'

const WIDTHS    = [390, 1920] as const
const PAGE      = '/background/talk'
const AVAILABLE = existsSync(FILE) || !!process.env.TIDEMARK_TALK_MASTER
const READERS   = RECORDING.slides[1]![0]!
const MEASURE   = RECORDING.slides[2]![0]!
const CLOSING   = RECORDING.slides[12]![0]!
const FIGURE    = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'
const SPEAKER   = 'figure .tk-corner .tk-label text'

if (!AVAILABLE && !process.env.TEST_WORKER_INDEX) {
  const mark = process.env.GITHUB_ACTIONS ? '::warning title=Talk playback untested::' : ''
  console.warn(`${mark}Skipping talk playback and seeking. Set TIDEMARK_TALK_MASTER to the pinned master.`)
}

test.beforeAll(() => {
  if (AVAILABLE) expect(hash('sha256', readFileSync(FILE))).toBe(RECORDING.sha256)
})

test('shows the compact horizontal tape above a full-width stage on a 390 px phone with no overflow', async ({ page }) => {
  await opened(page, PAGE, 390)
  await expect(page.locator('.tm-talk-mbar')).toBeVisible()
  await expect(page.locator('.tm-talk-rail')).toBeHidden()
  const bar   = (await page.locator('.tm-talk-mbar').boundingBox())!
  const stage = (await page.locator('.tm-talk-stage').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(stage.y + 2)
  expect(stage.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('pans the slide with the keyboard and keeps numbered targets and both edge tips on the phone', async ({ page }) => {
  await opened(page, PAGE, 390)
  const slide = page.getByRole('region', { exact: true, name: 'Slide' })
  expect(await slide.evaluate(frame => frame.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Zoom slide' }).press('Enter')
  await slide.press('ArrowRight')
  await expect.poll(() => slide.evaluate(frame => frame.scrollLeft)).toBeGreaterThan(0)
  const tape = page.locator('.tm-talk-tfield')
  const blocks = tape.locator('.tm-talk-tblock')
  await expect(blocks).toHaveCount(13)
  const targets = await blocks.evaluateAll(buttons => buttons.map(button => {
    const { height, width } = button.getBoundingClientRect()
    const label = button.querySelector('.tm-talk-tbn')!
    return { height, number: label.textContent, visible: label.getBoundingClientRect().width > 0, width }
  }))
  for (const [index, target] of targets.entries()) {
    expect(target.visible).toBe(true)
    expect(target.number).toBe(String(index + 1).padStart(2, '0'))
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(24)
  }
  const box = (await tape.boundingBox())!
  await edgeTip(page, tape, 1)
  await edgeTip(page, tape, box.width - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('leaves sidebar keys alone, ignores held toggles and pauses on a second immediate press', async ({ page }) => {
  await opened(page, PAGE, 1280)
  const link = page.locator('.VPSidebar a').first()
  await link.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('m')
  await page.keyboard.press('t')
  await expect(link).toBeFocused()
  expect((await playhead(page)).time).toBe(0)
  const play = page.locator('.tm-talk-play-sq')
  await play.focus()
  await play.dispatchEvent('keydown', { key: 'm', repeat: true })
  await play.dispatchEvent('keydown', { key: 't', repeat: true })
  await play.dispatchEvent('keydown', { key: ' ', repeat: true })
  await expect(page.getByRole('button', { name: 'Mute audio', exact: true })).toBeVisible()
  await expect(play).toBeFocused()
  await play.evaluate(button => {
    const player = document.querySelector('audio')!
    player.muted = true
    const control = button as HTMLButtonElement
    control.click()
    control.click()
  })
  expect((await playhead(page)).paused).toBe(true)
  await expect(play).toHaveAttribute('aria-pressed', 'false')
})

test('reports a failed recording and releases the pause button', async ({ page }) => {
  await page.route(`**/${RECORDING.file}`, route => route.abort())
  await opened(page, PAGE, 1280)
  const play = page.locator('.tm-talk-play-sq')
  await play.click()
  await expect(page.locator('.tm-talk [role="alert"]')).toContainText('could not play')
  await expect(play).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(async () => (await playhead(page)).paused).toBe(true)
})

for (const width of [1280, 1920] as const) {
  test(`sets the vertical three-lane rail left of the wide stage at ${width} px with no On This Page column`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
    await expect(page.locator('.tm-talk-mbar')).toBeHidden()
    const rail  = (await page.locator('.tm-talk-rail').boundingBox())!
    const stage = (await page.locator('.tm-talk-stage').boundingBox())!
    expect(rail.x + rail.width).toBeLessThanOrEqual(stage.x)
    expect(rail.y).toBeLessThan(stage.y + stage.height)
    expect(stage.width).toBeGreaterThan(rail.width * 5)
  })
}

for (const width of WIDTHS) {
  test.describe(`at ${width} px`, () => {
    test('offers the recording and both tracks from the site\'s own origin', async ({ baseURL, page }) => {
      await opened(page, PAGE, width)
      const audio = page.locator('audio')
      await expect(audio.locator('source')).toHaveAttribute('type', 'audio/webm')
      const [src, captions, chapters] = await audio.evaluate(player => [
        player.querySelector('source')!.src,
        ...[...player.querySelectorAll('track')].map(track => track.src)
      ])
      for (const address of [src, captions, chapters]) {
        expect(new URL(address!).origin).toBe(new URL(baseURL!).origin)
      }
      expect(src).toContain(`/${FOLDER}/${RECORDING.file}`)
      expect(captions).toContain(TRACKS.captions)
      expect(chapters).toContain(TRACKS.chapters)
      const transcript = await page.request.get(captions!)
      const headings   = await page.request.get(chapters!)
      expect((await transcript.text()).match(/-->/gu)).toHaveLength(RECORDING.lines.length)
      expect((await headings.text()).match(/-->/gu)).toHaveLength(13)
    })

    test('keeps the page within the window and passes its accessibility checks', async ({ page }) => {
      await opened(page, PAGE, width)
      await page.locator(timelineScope(width)).getByRole('button', { name: 'Open transcript' }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze()
      expect(violations.map(rule => rule.id)).toEqual([])
    })
  })

  if (!AVAILABLE) continue

  test.describe(`at ${width} px, playback`, () => {
    test('starts the full recording on the site', async ({ baseURL, page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const { duration, src } = await played(page)
      expect(new URL(src).origin).toBe(new URL(baseURL!).origin)
      expect(duration).toBeCloseTo(RECORDING.duration, 0)
      await expect.poll(async () => (await playhead(page)).time).toBeGreaterThan(0)
    })
  })

  test.describe(`at ${width} px, by chapter and beat`, () => {
    test('seeks to a chapter and sets the moment in the address', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3, width)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBe(MEASURE)
      expect((await playhead(page)).time).toBeGreaterThanOrEqual(MEASURE - 0.01)
      await page.locator('audio').evaluate(audio => { (audio as HTMLAudioElement).pause() })
      const figure = page.locator(FIGURE)
      await expect(figure).toHaveAttribute('aria-label', 'One number, read two ways')
      await expect(page.locator(SPEAKER)).toHaveText('Emma')
    })

    test('draws the figure at the beat of the moment and cross-highlights fact tokens', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await chosen(page, 3, width)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(MEASURE, 0)
      await page.getByRole('button', { name: 'Next beat' }).click()
      const beat  = 1
      const parts = await page.locator(FIGURE).evaluate(svg => {
        const timed = svg.querySelectorAll<SVGElement>('[data-at]:not([data-until])')
        return [...timed].map(part => [Number(part.dataset['at']), part.classList.contains('on')] as const)
      })
      expect(parts.length).toBeGreaterThan(0)
      expect(parts.filter(([at, on]) => on !== (at <= beat))).toEqual([])
      const firstFact = page.locator('button.tm-talk-fact').first()
      await firstFact.click()
      await expect(firstFact).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.tm-talk-highlight')).toHaveText("sensor's height on NAVD88")
    })
  })

  test.describe(`at ${width} px, keyboard navigation`, () => {
    test('plays only the chapter selected with the keyboard and stops at its voice boundary', async ({ browserName, page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const audio = page.locator('audio')
      await audio.evaluate(player => { (player as HTMLAudioElement).muted = true })
      const chapters = page.locator(timelineScope(width)).getByRole('button', { name: /^Slide /u })
      await chapters.first().focus()
      await page.keyboard.press(nextFocus(browserName))
      const second = chapters.nth(1)
      await expect(second).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await playhead(page)).paused).toBe(false)
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBe(READERS)
      const end = RECORDING.voices![1]![1]!
      await audio.evaluate((player, at) => { (player as HTMLAudioElement).currentTime = at }, end - 0.75)
      await expect.poll(async () => (await playhead(page)).paused).toBe(true)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(end, 2)
      await expect(second).toHaveAttribute('aria-current', 'true')
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBe(end)
    })

    test('seeks with the slider independently of beat shortcuts', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      const slider = page.getByRole('slider', { name: 'Seek recording' })
      await slider.focus()
      await seekKey(page, 'End', RECORDING.duration)
      await seekKey(page, 'Home', 0)
      await seekKey(page, 'PageUp', 10)
      await seekKey(page, 'ArrowRight', 11)
      await seekKey(page, 'ArrowUp', 12)
      await seekKey(page, 'ArrowDown', 11)
      await seekKey(page, 'PageDown', 1)
      await seekKey(page, 'Shift+ArrowLeft', 0.9)
      await expect(slider).toHaveAttribute('aria-valuenow', '0.9')
      await expect(slider).toHaveAttribute('aria-valuetext', /of 9:59/u)
    })
  })

  test.describe(`at ${width} px, pointer scrubbing`, () => {
    test('commits only on release and keeps the next Enter activation after a captured drag', async ({ page }) => {
      await opened(page, PAGE, width)
      await loaded(page)
      await page.locator('audio').evaluate(audio => { (audio as HTMLAudioElement).muted = true })
      const scope = page.locator(timelineScope(width))
      const chapter = scope.getByRole('button', { name: /^Slide 02:/u })
      await dragOutside(page, chapter, width)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(RECORDING.duration / 2, -1)
      expect(new URL(page.url()).hash).toBe('')
      await page.mouse.up()
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(RECORDING.duration / 2, -1)
      expect((await playhead(page)).paused).toBe(true)
      await chapter.press('Enter')
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBe(READERS)
      await expect.poll(async () => (await playhead(page)).paused).toBe(false)
    })
  })

  test.describe(`at ${width} px, transcript`, () => {
    test('reveals the closing chapter on pointer open, seeks by line and returns focus on close', async ({ page }) => {
      await opened(page, `${PAGE}#t=${CLOSING}`, width)
      await loaded(page)
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(CLOSING, 2)
      await expect(page.locator(SPEAKER)).toHaveText('James')
      const trigger = page.locator(timelineScope(width)).getByRole('button', { name: 'Open transcript' })
      await trigger.click()
      const sheet = page.getByRole('region', { name: 'Transcript' })
      const lines = sheet.locator('button.tm-talk-tbeat')
      await expect(lines).toHaveCount(RECORDING.lines.length)
      const index = RECORDING.lines.findIndex(line => line.at >= CLOSING)
      await expect(lines.nth(index)).toBeInViewport()
      const line = lines.nth(index + 1)
      await line.click()
      const at = RECORDING.lines[index + 1]!.at
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(at, 2)
      await expect(line).toHaveAttribute('aria-current', 'true')
      await page.keyboard.press('t')
      await expect(trigger).toBeFocused()
    })

    test('marks the line spanning a beat at 304 seconds and follows keyboard transcript jumps', async ({ page }) => {
      await opened(page, `${PAGE}#t=304`, width)
      await loaded(page)
      const index = lineAt(RECORDING.lines, 304, RECORDING.voices)
      const caption = page.locator('.tm-talk-caption [aria-current]')
      await expect(caption).toHaveText(RECORDING.lines[index]!.words)
      await page.keyboard.press('t')
      const sheet = page.getByRole('region', { name: 'Transcript' })
      const active = sheet.locator('button[aria-current]')
      await expect(active).toBeFocused()
      await expect(active).toBeInViewport()
      await page.keyboard.press('Enter')
      await expect.poll(() => heldIn(new URL(page.url()).hash)).toBe(RECORDING.lines[index]!.at)
      const other = RECORDING.lines[3]!
      const line = sheet.getByRole('button', { exact: true, name: other.words })
      await line.press('Enter')
      await expect.poll(async () => (await playhead(page)).time).toBeCloseTo(other.at, 2)
      await expect(line).toHaveAttribute('aria-current', 'true')
      await expect(caption).toHaveText(other.words)
      await sheet.getByRole('button', { name: 'Close transcript' }).click()
      await expect(page.getByRole('button', { name: 'Open transcript' })).toBeFocused()
    })
  })
}
