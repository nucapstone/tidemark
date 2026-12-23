import { describe, expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'

const PAGE = '/background/talk'
const FIGURE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'

describe("a slide on the talk page, under the site's own sheets", () => {
  test('takes its type, boxes, and marks from the standalone talk', async ({ page }) => {
    await opened(page, PAGE, 1440)
    const styled = await page.locator(FIGURE).evaluate(slide => {
      const read = (element: Element, ...names: string[]) => {
        const style = getComputedStyle(element)
        return names.map(name => style.getPropertyValue(name))
      }
      return {
        box: read(slide, 'line-height', 'text-rendering', 'box-sizing', 'border-top-style'),
        gauge: read(slide.querySelector('.gauge circle')!, 'stroke-width'),
        ladder: read(slide.querySelector('.tk-ladder')!, 'stroke-width', 'stroke-dasharray'),
        neatline: read(slide.querySelector('.tk-neat-outer')!, 'stroke-width')
      }
    })
    expect(styled).toStrictEqual({
      box: ['normal', 'auto', 'content-box', 'none'],
      gauge: ['2.4px'],
      ladder: ['12px', '48px, 48px'],
      neatline: ['2px']
    })
  })
})
