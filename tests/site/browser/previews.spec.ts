import { expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'

/**
 * The steps of the Reproduce overview whose preview shrinks a widget into a frame, each with how
 * many frames it holds: the Data overview's clone, each site's offsets figure, and the Sandbox's
 * glass.
 */
const FRAMED = [
  { count: 1, step: 3 },
  { count: 2, step: 4 },
  { count: 1, step: 5 }
] as const
const WIDTHS = [390, 768, 1280, 1920] as const

/**
 * Whether every frame in `frames` stands as tall and as wide as the widget it holds, within a
 * pixel, and holds one drawn.
 */
const whole = (frames: Element[]): boolean =>
  frames.every(frame => {
    const shown = frame.firstElementChild!.getBoundingClientRect()
    const box = frame.getBoundingClientRect()
    return shown.height > 0 && Math.abs(box.height - shown.height) <= 1 && Math.abs(box.width - shown.width) <= 1
  })

/**
 * Reads, on each of the next 180 animation frames, the width and height of every frame in `found`
 * beside those of the widget it holds, in that order.
 */
const sampled = (found: Element[]): Promise<number[][]> =>
  new Promise(done => {
    const taken: number[][] = []
    const sample = (): void => {
      taken.push(
        found.flatMap(each => {
          const box = each.getBoundingClientRect()
          const shown = each.firstElementChild!.getBoundingClientRect()
          return [box.width, box.height, shown.width, shown.height]
        })
      )
      if (taken.length < 180) requestAnimationFrame(sample)
      else done(taken)
    }
    sample()
  })

/**
 * Whether the sizes one animation frame read put a frame off its widget's width or height by over a pixel.
 */
const off = ([width, height, shownWidth, shownHeight]: number[]): boolean =>
  !(shownHeight! > 0 && Math.abs(height! - shownHeight!) <= 1 && Math.abs(width! - shownWidth!) <= 1)

for (const width of WIDTHS) {
  test.concurrent(`the Reproduce overview draws every framed preview whole to its foot at ${width} px`, async ({
    expect: check,
    page
  }) => {
    const nextWidth = WIDTHS[(WIDTHS.indexOf(width) + 1) % WIDTHS.length]!
    await opened(page, '/reproduce/', width)
    await FRAMED.reduce(async (done, { count, step }) => {
      await done
      await page.setViewportSize({ height: 900, width })
      await page.locator(`[data-visual="walkthrough"] [id$="-head-${step}"]`).click()
      const frames = page.locator(`[data-visual="walkthrough"] [id$="-panel-${step}"] .overflow-hidden:has(> .vp-doc)`)
      await check.poll(frames.count).toBe(count)
      await check
        .poll(() => frames.evaluateAll(whole), {
          message: `every preview frame of step ${step} stands as tall and as wide as its widget`
        })
        .toBe(true)
      await page.setViewportSize({ height: 900, width: nextWidth })
      await check
        .poll(() => frames.evaluateAll(whole), {
          message: `every preview frame of step ${step} follows the window to its new width`
        })
        .toBe(true)
    }, Promise.resolve())
  })
}

/** Start the sample once the clone has its first rendered height. */
const rendered = (frame: Element) =>
  new Promise<void>(resolve => {
    const observer = new ResizeObserver(() => {
      if (frame.firstElementChild!.getBoundingClientRect().height > 0) {
        observer.disconnect()
        resolve()
      }
    })
    observer.observe(frame.firstElementChild!)
  })

test('step 3 of the Reproduce overview keeps its frame as tall as the clone while the clone fills', async ({
  page,
  scheme
}) => {
  await page.emulateMedia(scheme, 'no-preference')
  await opened(page, '/reproduce/', 1280)
  await page.locator('[data-visual="walkthrough"] [id$="-head-3"]').click()
  const frames = page.locator('[data-visual="walkthrough"] [id$="-panel-3"] .overflow-hidden:has(> .vp-doc)')
  await expect.poll(frames.count).toBe(1)
  await frames.evaluate(rendered)
  const sizes = await frames.evaluateAll(sampled)
  expect(sizes.filter(off), "animation frames with the frame off the clone's size during the fill").toEqual([])
})
