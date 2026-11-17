// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { defineComponent }      from 'vue'

import { KEY, useFamily } from '../../../../theme/components/findings/page.ts'
import { browser, test }  from '../../../common/harness/mounting.ts'

/**
 * Reads where the filter's key and the card a mark opens stand, with a key
 * 300 by 72 px in a window `width` wide, beside the outline's margin `aside`
 * where the page lays one, the window's width set on the root as well, since
 * happy-dom lays out no box to measure it from.
 */
async function docked(width: number, aside: DOMRectInit | null): Promise<Record<string, unknown>> {
  browser().setViewport({ height: 900, width })
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width)
  const key = document.createElement('div')
  vi.spyOn(key, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 72, width: 300 }))
  if (aside) {
    document.body.insertAdjacentHTML('beforeend', '<div class="VPDoc"><div class="aside"></div></div>')
    vi.spyOn(document.querySelector('.aside')!, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect(aside))
  }
  KEY.value = key
  const widget = mount(defineComponent({ setup: () => ({ family: useFamily() }), template: '<div />' }))
  await flushPromises()
  const { dock } = widget.vm.family
  return { ...dock.card.value, ...dock.key.value }
}

describe('where the filter’s key and the card a mark opens stand', () => {
  test('docks the two in the window’s lower right corner where the page lays no outline', async () => {
    expect(await docked(1024, null)).toMatchObject({
      '--tm-key-height' : '72px',
      '--tm-swell-x'    : '0px',
      left              : '692px',
      paddingBottom     : '88px',
      right             : '24px',
      width             : '316px',
      zIndex            : 'calc(var(--vp-z-index-local-nav) + 1)'
    })
  })

  test('centers the two on the outline’s margin, the card as wide as the margin', async () => {
    expect(await docked(1920, { height: 600, width: 360, x: 1500, y: 0 })).toMatchObject({
      '--tm-swell-x' : '22px',
      left           : '1500px',
      right          : '90px',
      width          : '360px'
    })
  })

  test('keeps the two inside the window’s corner where the margin centers them past it', async () => {
    expect(await docked(1920, { height: 600, width: 256, x: 1640, y: 0 })).toMatchObject({
      left  : '1588px',
      right : '24px',
      width : '316px'
    })
  })
})
