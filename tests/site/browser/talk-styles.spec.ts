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
        box   : read(slide, 'line-height', 'text-rendering', 'box-sizing', 'border-top-style'),
        coast : read(slide.querySelector('.tr-coast')!, 'stroke-width'),
        gap   : read(slide.querySelector('.tr-gap')!, 'stroke-width', 'stroke-dasharray'),
        ring  : read(slide.querySelector('.tr-pass-ring')!, 'stroke-width')
      }
    })
    expect(styled).toStrictEqual({
      box   : ['normal', 'auto', 'content-box', 'none'],
      coast : ['1.15px'],
      gap   : ['1.6px', '3px, 3.5px'],
      ring  : ['1.75px']
    })
  })
})
