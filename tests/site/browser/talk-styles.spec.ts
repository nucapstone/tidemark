import { describe, expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'

const PAGE = '/background/talk'
const FIGURE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'

describe("a slide on the talk page, under the site's own sheets", () => {
  test('takes its type, boxes, and marks from the standalone talk', async ({ page }) => {
    await opened(page, PAGE, 1440)
    const styled = await page.locator(FIGURE).evaluate(
      (slide, wanted: Record<string, [string, ...string[]]>) =>
        Object.fromEntries(
          Object.entries(wanted).map(([part, [selector, ...names]]) => {
            const style = getComputedStyle(slide.parentElement!.querySelector(selector)!)
            return [part, names.map(name => style.getPropertyValue(name))]
          })
        ),
      {
        box: ['svg.tk-slide', 'line-height', 'text-rendering', 'box-sizing', 'border-top-style'],
        gauge: ['.gauge circle', 'stroke-width'],
        ladder: ['.tk-ladder', 'stroke-width', 'stroke-dasharray'],
        neatline: ['.tk-neat-outer', 'stroke-width']
      }
    )
    expect(styled).toStrictEqual({
      box: ['normal', 'geometricprecision', 'content-box', 'none'],
      gauge: ['2.4px'],
      ladder: ['12px', '48px, 48px'],
      neatline: ['2px']
    })
  })
})
