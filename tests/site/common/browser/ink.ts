import sharp from 'sharp'

import type { Page } from './page.ts'

/** A chip's box, and the element inside it that holds its text. */
export interface Chip {
  chip: string
  /** Leaves the page unscrolled, for a chip a hover holds open. */
  still?: boolean
  text?: string
}

/**
 * Captures a clip inside the viewport. Capturing past it resizes the page, which
 * can cross a breakpoint and render a marked element anew, or drop a held hover.
 */
async function capture(page: Page, clip: { height: number; scale: number; width: number; x: number; y: number }) {
  const { data } = await page.command<{ data: string }>('Page.captureScreenshot', {
    captureBeyondViewport: false,
    clip
  })
  return sharp(Buffer.from(data, 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true })
}

/**
 * Finds the middle of the pixel rows that differ between two captures, counting
 * each outer row by its strength.
 */
function inkMiddle(
  bare: Awaited<ReturnType<typeof capture>>,
  chip: string,
  shown: Awaited<ReturnType<typeof capture>>
): number {
  const stride = shown.info.width * shown.info.channels
  const rows = Array.from({ length: shown.info.height }, (_, row) =>
    shown.data
      .subarray(row * stride, (row + 1) * stride)
      .reduce((most, value, index) => Math.max(most, Math.abs(value - bare.data[row * stride + index]!)), 0)
  )
  const full = Math.max(...rows)
  if (!full) throw new Error(`No ink found in ${chip}`)
  const first = rows.findIndex(row => row > full / 10)
  const last = rows.findLastIndex(row => row > full / 10)
  return (first + 1 - rows[first]! / full + last + rows[last]! / full) / 2
}

/**
 * Sets a chip's text to three capitals marked `data-ink`, moves the chip's top
 * onto a whole pixel, then measures the box inside its top and bottom borders in
 * page coordinates.
 *
 * The page paints a baseline on a whole pixel, so a chip left between two reads
 * off center by where it lies on the page.
 */
function marked(page: Page, wanted: Chip) {
  return page.evaluate(({ chip, still, text }: Chip) => {
    const shown = [...document.querySelectorAll<HTMLElement>(chip)].find(node => node.checkVisibility())!
    const target = text ? shown.querySelector<HTMLElement>(text)! : shown
    target.textContent = 'HHH'
    target.dataset['ink'] = ''
    if (!still) shown.scrollIntoView({ behavior: 'instant', block: 'center' })
    const style = getComputedStyle(shown)
    const pixels = (side: 'borderBottomWidth' | 'borderTopWidth' | 'top') =>
      CSSNumericValue.parse(style[side]).to('px').value
    // A static box reads its `top` as `auto`, which holds no length until the box is positioned.
    if (style.position === 'static') shown.style.position = 'relative'
    const { y } = shown.getBoundingClientRect()
    shown.style.top = `${pixels('top') + Math.round(y) - y}px`
    const rect = shown.getBoundingClientRect()
    const top = rect.y + scrollY + pixels('borderTopWidth')
    const bottom = rect.bottom + scrollY - pixels('borderBottomWidth')
    return { height: bottom - top, width: rect.width, x: rect.x + scrollX, y: top }
  }, wanted)
}

/**
 * Measures how far below the middle of its box a chip's capitals sit, in CSS
 * pixels, from the pixel rows that change once the text is hidden.
 */
export async function inkOffset(page: Page, chip: Chip): Promise<number> {
  const box = await marked(page, chip)
  const clip = {
    height: Math.ceil(box.height) + 6,
    scale: 1,
    width: box.width,
    x: box.x,
    y: Math.floor(box.y) - 3
  }
  const shown = await capture(page, clip)
  await page.locator('[data-ink]').evaluate(node => {
    node.style.color = 'transparent'
  })
  const bare = await capture(page, clip)
  await page.locator('[data-ink]').evaluate(node => {
    delete node.dataset['ink']
    node.style.color = ''
  })
  const middle = inkMiddle(bare, chip.chip, shown)
  return clip.y + (middle * clip.height) / shown.info.height - (box.y + box.height / 2)
}
