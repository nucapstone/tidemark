import { expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'
import { inkOffset } from '../common/browser/ink.ts'
import { collisions, OPEN, PAGE } from '../common/browser/talk-layout.ts'
import { slideNumber } from '../common/browser/talk.ts'

const CHIPS = [
  { chip: '.tm-talk-fact', text: '.tm-talk-fkey' },
  { chip: '.tm-talk-fact', text: '.tm-talk-fval' },
  { chip: '.tm-talk-fact', text: '.tm-talk-fwhen' },
  { chip: '.tm-talk-voice-head', text: '.tm-talk-speaker' },
  { chip: '.tm-talk-voice-head', text: '.tm-talk-beatname' },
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
  { chips: [...CHIPS, ZOOM], field: '.tm-talk-tfield', tip: '.tm-talk-ttip', width: 390 },
  { chips: CHIPS, field: '.tm-talk-vfield', tip: '.tm-talk-vtip', width: 1440 }
]

for (const { chips, field, tip, width } of TIPS) {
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
    const offsets = await chips.reduce(async (done: Promise<[string, number][]>, chip) => {
      const read = await done
      return [...read, [[chip.chip, chip.text].join(' '), await inkOffset(page, chip)] as [string, number]]
    }, Promise.resolve([]))
    await page.locator('button[aria-label="Close transcript"]').click()
    await page.locator(field).evaluate(node => {
      node.scrollIntoView({ behavior: 'instant', block: 'center' })
    })
    await page.locator(field).hover()
    offsets.push([tip, await inkOffset(page, { chip: tip, still: true, text: '.tm-talk-ttip-tc' })])
    expect(offsets.filter(([, offset]) => Math.abs(offset) > 0.5)).toEqual([])
  })
}

for (const width of [390, 768, 1024, 1440, 1920]) {
  test(`keeps the talk's controls apart and inside it at ${width} px`, async ({ page }) => {
    await opened(page, PAGE, width)
    await expect.poll(() => collisions(page)).toEqual([])
    // Slide 10 is in part III, whose name makes the longest plate readout.
    await slideNumber(page, width, 10).click()
    await expect.poll(page.locator('.tm-talk-counter').text).toContain('PART III')
    await page.evaluate(async () => {
      await document.fonts.ready
    })
    await expect.poll(() => collisions(page)).toEqual([])
    await page.locator('.tm-talk-fact').click()
    await expect.poll(page.locator('.tm-talk-linked-tag').visible).toBe(true)
    await expect.poll(() => collisions(page)).toEqual([])
  })
}
