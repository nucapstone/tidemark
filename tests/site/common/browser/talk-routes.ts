import sharp from 'sharp'
import { expect, vi } from 'vitest'

import { SLIDES } from '../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { opened } from './fixtures.ts'
import type { Page } from './page.ts'
import { PAGE } from './talk-layout.ts'
import { playhead } from './talk.ts'

/**
 * What two pictures of one moment may differ by. Anti-aliasing redraws thin
 * edges by part of a pixel, so a pixel counts only where one picture's channel
 * lies more than `level` of 255 outside every value the other holds within a
 * pixel of it. At most `pixels` of them may, and no 2×2 square may be made of
 * them.
 */
const ALLOWED = { level: 8, pixels: 150 }
/** How fast the recording is played until `NEAR` seconds short of a moment. */
const RATE = 4
const NEAR = 1
const SLIDE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'

/**
 * A slide's beats in order, each with the second it is pictured at: halfway
 * through, or one second in for the last beat of the talk, ahead of the closing
 * drawing that holds back frames for seconds.
 */
export const beatsOf = (slide: number) =>
  RECORDING.slides[slide]!.map((start, beat) => {
    const end = RECORDING.slides[slide]![beat + 1] ?? RECORDING.slides[slide + 1]?.[0] ?? RECORDING.duration
    return { at: end === RECORDING.duration ? start + 1 : (start + end) / 2, beat, end, slide }
  })

export type Beat = ReturnType<typeof beatsOf>[number]
export type Picture = Awaited<ReturnType<typeof picture>>

/** Runs `run` on each item once the one before it has finished. */
export async function inTurn<Item>(
  [item, ...rest]: readonly Item[],
  run: (item: Item) => Promise<void>
): Promise<void> {
  if (item === undefined) return
  await run(item)
  await inTurn(rest, run)
}

/** Waits for the stage to name the slide and the clock to name the beat, since neither follows a jump at once. */
async function standing(page: Page, { beat, slide }: Beat): Promise<void> {
  // `vi.waitFor` rather than `expect.poll`, which cases running at once cannot share.
  await vi.waitFor(async () => {
    expect(await page.locator(SLIDE).attribute('aria-label')).toBe(SLIDES[slide]!.slide.name)
    expect(await page.locator('.tm-talk-beatno').text()).toContain(`BEAT ${String(beat + 1).padStart(2, '0')} /`)
  }, 10_000)
}

/** Waits for the recording's metadata, so a seek has a place to go. */
async function sounding(page: Page): Promise<void> {
  await vi.waitFor(async () => {
    expect(await page.locator('audio').evaluate(audio => (audio as HTMLAudioElement).readyState)).toBeGreaterThan(0)
  }, 10_000)
}

/**
 * Waits for the faces to load, for the grain a slide rasters after it is drawn,
 * for the stage's animations to end, and, on a moving slide, for the worker that
 * measures the recording to finish, since no voice draws before it.
 */
async function settled(page: Page, moving: boolean): Promise<void> {
  await page.locator('.tm-talk-frame').evaluate(async (frame, measure) => {
    if (measure) await (window as unknown as { measured: Promise<void> }).measured
    await document.fonts.ready
    const grain = frame.querySelector('.tk-layer:not([aria-hidden]) .tk-grain')
    if (grain) {
      if (!grain.firstElementChild) {
        await new Promise<void>(laid => {
          new MutationObserver((_, watch) => {
            watch.disconnect()
            laid()
          }).observe(grain, { childList: true })
        })
      }
      const mask = (grain.firstElementChild as HTMLElement).style.maskImage
      await Object.assign(new Image(), { src: mask.slice(mask.indexOf('"') + 1, mask.lastIndexOf('"')) }).decode()
    }
    await new Promise<void>(painted => {
      requestAnimationFrame(() => requestAnimationFrame(() => painted()))
    })
    const ending = frame
      .getAnimations({ subtree: true })
      .filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
    await Promise.allSettled(ending.map(animation => animation.finished))
  }, moving)
}

/** The stage's pixels, once two frames have been painted. */
export async function picture(page: Page) {
  const clip = await page.locator('.tm-talk-frame').evaluate(
    frame =>
      new Promise<{ height: number; scale: number; width: number; x: number; y: number }>(measured => {
        scrollTo({ behavior: 'instant', top: 0 })
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const { height, width, x, y } = frame.getBoundingClientRect()
            measured({ height, scale: 1, width, x: x + scrollX, y: y + scrollY })
          })
        )
      })
  )
  const { data } = await page.command<{ data: string }>('Page.captureScreenshot', { clip, format: 'png' })
  return sharp(Buffer.from(data, 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true })
}

/** Whether a pixel of `one` lies outside the range `other` holds around it. */
function apart(one: Picture, other: Picture, x: number, y: number): boolean {
  const { width, height } = one.info
  return [0, 1, 2].some(channel => {
    let [low, high] = [255, 0]
    for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, height - 1); v++) {
      for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, width - 1); u++) {
        const near = other.data[(v * width + u) * 3 + channel]!
        ;[low, high] = [Math.min(low, near), Math.max(high, near)]
      }
    }
    const value = one.data[(y * width + x) * 3 + channel]!
    return value < low - ALLOWED.level || value > high + ALLOWED.level
  })
}

/** What `other` shows beyond the differences allowed from `one`, or nothing. */
export function strayed(one: Picture, other: Picture): string {
  const { width, height } = one.info
  if (width !== other.info.width || height !== other.info.height) {
    return `${width}×${height} against ${other.info.width}×${other.info.height}`
  }
  const over = new Uint8Array(width * height)
  let [count, squares] = [0, 0]
  let [left, top, right, bottom] = [width, height, 0, 0]
  for (let pixel = 0; pixel < over.length; pixel++) {
    const [x, y] = [pixel % width, Math.floor(pixel / width)]
    if (!apart(one, other, x, y) && !apart(other, one, x, y)) continue
    over[pixel] = 1
    count++
    ;[left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
    if (x && y && over[pixel - 1] && over[pixel - width] && over[pixel - width - 1]) squares++
  }
  return squares || count > ALLOWED.pixels
    ? `${count} pixels past ${ALLOWED.level} levels, ${squares} squares, in ${left},${top} to ${right},${bottom}`
    : ''
}

/**
 * Presses Play and pauses at the first frame or time update at or past `at`,
 * reading where that is. A costly drawing can hold back frames for seconds
 * while the recording runs on, which time updates still report.
 */
async function playedTo(page: Page, at: number): Promise<number> {
  // The watch starts ahead of the press, since a busy stage answers late and the recording runs on.
  const paused = page.locator('audio').evaluate(
    (element, [end, rate, near]) =>
      new Promise<number>(stopped => {
        const audio = element as HTMLAudioElement
        audio.playbackRate = rate!
        const watching = new AbortController()
        const reached = () => {
          if (watching.signal.aborted) return
          if (audio.currentTime >= end! - near!) audio.playbackRate = 1
          if (audio.currentTime < end!) return
          watching.abort()
          audio.pause()
          stopped(audio.currentTime)
        }
        const look = () => {
          reached()
          if (!watching.signal.aborted) requestAnimationFrame(look)
        }
        audio.addEventListener('timeupdate', reached, { signal: watching.signal })
        look()
      }),
    [at, RATE, NEAR]
  )
  await page.locator('.tm-talk-play').click()
  return paused
}

/** Plays into a slide from the end of the one before, keeping each beat's picture and second. */
export async function byPlaying(page: Page, slide: number, moving: boolean) {
  // Every later load promises the end of the measuring, which the player's worker marks by terminating.
  await page.addInitScript(() => {
    const { terminate } = Worker.prototype
    ;(window as unknown as { measured: Promise<void> }).measured = new Promise(done => {
      Worker.prototype.terminate = function () {
        terminate.call(this)
        done()
      }
    })
  })
  // A change of fragment alone would not load the page again.
  await page.command('Page.navigate', { url: 'about:blank' })
  await opened(page, slide ? `${PAGE}#t=${beatsOf(slide - 1).at(-1)!.at}` : PAGE, 1280)
  await sounding(page)
  await page.locator('audio').evaluate(audio => {
    ;(audio as HTMLAudioElement).muted = true
  })
  const seen: (Beat & { pixels: Picture })[] = []
  // One playthrough, so each beat is reached from the one before it.
  await inTurn(beatsOf(slide), async beat => {
    const at = await playedTo(page, beat.at)
    expect(at, `paused late for beat ${beat.beat + 1}`).toBeLessThan(beat.end)
    await standing(page, beat)
    await settled(page, moving)
    seen.push({ ...beat, at, pixels: await picture(page) })
  })
  return seen
}

/** Loads the page afresh at a second of a beat, and waits for the stage to stand there. */
export async function addressed(page: Page, beat: Beat, moving: boolean): Promise<void> {
  await page.command('Page.navigate', { url: 'about:blank' })
  await opened(page, `${PAGE}#t=${Math.round(beat.at * 1000) / 1000}`, 1280)
  await vi.waitFor(async () => {
    expect((await playhead(page)).time).toBeCloseTo(beat.at, 2)
  }, 10_000)
  await standing(page, beat)
  await settled(page, moving)
}

/**
 * Steps through a slide's beats with the arrow keys, forward from the slide
 * before it, and back from the second slide for the first.
 */
export async function byStepping(page: Page, slide: number, reached: (beat: Beat) => Promise<void>): Promise<void> {
  const from = slide ? beatsOf(slide - 1).at(-1)! : beatsOf(1)[0]!
  await page.command('Page.navigate', { url: 'about:blank' })
  await opened(page, `${PAGE}#t=${from.at}`, 1280)
  await sounding(page)
  await standing(page, from)
  await inTurn(slide ? beatsOf(slide) : beatsOf(slide).toReversed(), async beat => {
    await page.press(slide ? 'ArrowRight' : 'ArrowLeft')
    await standing(page, beat)
    await settled(page, false)
    await reached(beat)
  })
}
