// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { browser, test } from '../../../common/harness/mounting.ts'
import { mounted } from './mounted.ts'

describe('the leaders from the fact cards', () => {
  test.for([
    { read: 0, slide: 0 },
    { read: 1, slide: 3 }
  ])('reads slide $slide’s rectangle only for a change to a fact’s row', async ({ read, slide }) => {
    browser().setViewport({ width: 1280 })
    const talk = await mounted(RECORDING.slides[slide]![1])
    const [row, aside] = [document.createElement('span'), document.createElement('i')]
    row.className = 'tk-entry-who'
    talk.get('.tm-talk-frame').element.append(row, aside)
    await flushPromises()
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    const frames = (): unknown[] => rects.mock.contexts.filter(on => (on as Element).matches('.tm-talk-frame'))
    aside.setAttribute('transform', 'scale(2)')
    await flushPromises()
    expect(frames()).toHaveLength(0)
    row.setAttribute('transform', 'scale(2)')
    await flushPromises()
    expect(frames()).toHaveLength(read)
  })
})
