import { describe, expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'

const PAGE = '/background/talk'
const FIGURE = 'figure .tk-layer:not([aria-hidden]) svg.tk-slide'

describe("a slide on the talk page, under the site's own sheets", () => {
  test('takes its type, boxes, and marks from the standalone talk', async ({ page }) => {
    await opened(page, PAGE, 1440)
    await expect.poll(page.locator(FIGURE).count).toBe(1)
    const styled = (selector: string, ...names: string[]) =>
      Promise.all(names.map(name => page.locator(selector).css(name)))
    expect({
      box: await styled(FIGURE, 'line-height', 'text-rendering', 'box-sizing', 'border-top-style'),
      gauge: await styled(`${FIGURE} .gauge circle`, 'stroke-width'),
      ladder: await styled(`${FIGURE} .tk-ladder`, 'stroke-width', 'stroke-dasharray'),
      neatline: await styled(`${FIGURE} .tk-neat-outer`, 'stroke-width')
    }).toStrictEqual({
      box: ['normal', 'geometricprecision', 'content-box', 'none'],
      gauge: ['2.4px'],
      ladder: ['12px', '48px, 48px'],
      neatline: ['2px']
    })
  })
})
