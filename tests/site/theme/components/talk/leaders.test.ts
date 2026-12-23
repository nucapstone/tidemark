// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { browser, test } from '../../../common/harness/mounting.ts'
import { mounted } from './mounted.ts'

/**
 * Stands in for layout, giving the frame, a slide's row, and each fact card a
 * box of its own.
 */
function laidOut(this: Element): DOMRect {
  if (this.matches('.tm-talk-frame')) return new DOMRect(0, 0, 640, 360)
  if (this.matches('.tk-entry-who')) return new DOMRect(380, 90, 100, 10)
  if (this.matches('.tm-talk-card')) return new DOMRect(0, this.previousElementSibling ? 500 : 400, 640, 20)
  return new DOMRect(0, 0, 640, 600)
}

describe('the leaders from the fact cards', () => {
  test.for([
    { drawn: [], width: 1279 },
    { drawn: ['M0 410H633V88H610', 'M0 510H620V102H610'], width: 1280 }
  ])('draws $drawn.length leaders to the rows a slide names at $width pixels', async ({ drawn, width }) => {
    browser().setViewport({ width })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(laidOut)
    const talk = await mounted(RECORDING.slides[3]![1])
    const row = document.createElement('span')
    row.className = 'tk-entry-who'
    row.textContent = 'HAY ET AL. · 2025'
    talk.get('.tm-talk-frame').element.append(row)
    await vi.waitFor(() => {
      expect(talk.findAll('.tm-talk-leader path').map(path => path.attributes('d'))).toEqual(drawn)
    })
    await talk.get('.tm-talk-index-step').trigger('click')
    await vi.waitFor(() => {
      expect(talk.find('.tm-talk-leader').exists()).toBe(false)
    })
  })
})
