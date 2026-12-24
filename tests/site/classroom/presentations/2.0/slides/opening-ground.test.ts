// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { expect, vi } from 'vitest'

import { OPENING } from '../../../../../../docs/classroom/presentations/2.0/slides/opening.ts'
import { H, W } from '../../../../../../docs/classroom/presentations/stage/schemas.ts'
import { resizing } from '../../../../common/harness/mounting.ts'
import { staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * Stands in canvases that take every color and call, each made into a file and
 * decoded at once.
 */
function painting(): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function penned(this: HTMLCanvasElement) {
    const pen = { canvas: this, createLinearGradient: () => ({ addColorStop: () => {} }) }
    return new Proxy(pen, { get: (held, name) => Reflect.get(held, name) ?? (() => {}) }) as never
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob()))
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue()
}

/**
 * Slide 1 drawn on a stage of its full size, with `ground` naming whether each
 * of its pictures shows and `loading` answering for the browser as each picture
 * loads.
 */
async function pictured(lay: (width: number) => Promise<void>) {
  const scene = staged(OPENING)
  const pictures = (): SVGImageElement[] =>
    [...scene.svg.querySelectorAll('image')].filter(image => image.getAttribute('preserveAspectRatio') === 'none')
  await lay(W)
  await flushPromises()
  return {
    ground: () => pictures().map(({ style }) => style.display),
    leave: () => scene.svg.parentElement!.remove(),
    loading: () => pictures().forEach(image => image.dispatchEvent(new Event('load')))
  }
}

test('shows the pictures of a slide 1 built again with no picture left to load', async () => {
  const lay = resizing()
  staging()
  painting()
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(W)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(H)
  const first = await pictured(lay)
  const before = first.ground()
  first.loading()
  const after = first.ground()
  first.leave()
  const again = await pictured(lay)
  expect([before, after, again.ground()]).toStrictEqual([
    ['none', 'none', 'none'],
    ['', '', ''],
    ['', '', '']
  ])
})
