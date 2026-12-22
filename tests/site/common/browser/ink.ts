import sharp from 'sharp'

import type { Page } from './page.ts'

/** A chip's box, and the element inside it that holds its text. */
export interface Chip {
  chip   : string
  text?  : string
}

/**
 * Measures how far below the middle of its box a chip's capitals sit, in CSS
 * pixels, from the pixel rows that change once the text is hidden.
 */
export async function inkOffset(page: Page, { chip, text }: Chip): Promise<number> {
  const box = await page.evaluate(
    ([outer, inner]) => {
      const shown = [...document.querySelectorAll<HTMLElement>(outer!)].find(node => node.checkVisibility())!
      const target = inner ? shown.querySelector<HTMLElement>(inner)! : shown
      target.textContent = 'HHH'
      target.dataset['ink'] = ''
      shown.scrollIntoView({ behavior: 'instant', block: 'center' })
      const rect = shown.getBoundingClientRect()
      const style = getComputedStyle(shown)
      const top = rect.y + scrollY + Number.parseFloat(style.borderTopWidth)
      const bottom = rect.bottom + scrollY - Number.parseFloat(style.borderBottomWidth)
      return { height: bottom - top, width: rect.width, x: rect.x + scrollX, y: top }
    },
    [chip, text]
  )
  const clip = {
    height : Math.ceil(box.height) + 6,
    scale  : 1,
    width  : box.width,
    x      : box.x,
    y      : Math.floor(box.y) - 3
  }
  const capture = async () => {
    const { data } = await page.command<{ data: string }>('Page.captureScreenshot', {
      captureBeyondViewport: true,
      clip
    })
    return sharp(Buffer.from(data, 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  }
  const shown = await capture()
  await page.locator('[data-ink]').evaluate(node => {
    node.style.color = 'transparent'
  })
  const bare = await capture()
  await page.locator('[data-ink]').evaluate(node => {
    delete node.dataset['ink']
    node.style.color = ''
  })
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
  const middle = (first + 1 - rows[first]! / full + last + rows[last]! / full) / 2
  return clip.y + (middle * clip.height) / shown.info.height - (box.y + box.height / 2)
}
