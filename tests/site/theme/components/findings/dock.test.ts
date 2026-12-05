// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { unrefElement }         from '@vueuse/core'
import { describe, expect, vi } from 'vitest'
import { defineComponent }      from 'vue'

import { FILTER_KEY, PILL } from '../../../../../docs/.vitepress/theme/components/findings/dock.ts'
import { useFamily }        from '../../../../../docs/.vitepress/theme/components/findings/page.ts'
import { mounted }          from '../../../common/findings/page.ts'
import { browser, test }    from '../../../common/harness/mounting.ts'

/**
 * Makes an element that measures as the box `box`, since happy-dom lays out
 * no box of its own.
 */
function boxed(box: DOMRectInit, element: HTMLElement = document.createElement('div')): HTMLElement {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect(box))
  return element
}

/**
 * Reads where the filter's key and the card a mark opens stand, with a key
 * 300 by 72 px in a window `width` wide, beside the outline's margin `aside`
 * where the page lays one, and a figure pill measuring as the box `pill` over
 * the key where the page holds one, the window's width set on the root as
 * well, since happy-dom lays out no box to measure it from.
 */
async function docked(
  width : number,
  aside : DOMRectInit | null,
  pill  : DOMRectInit | null = null
): Promise<Record<'card' | 'key', object>> {
  browser().setViewport({ height: 900, width })
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width)
  if (aside) {
    document.body.insertAdjacentHTML('beforeend', '<div class="VPDoc"><div class="aside"></div></div>')
    boxed(aside, document.querySelector<HTMLElement>('.aside')!)
  }
  FILTER_KEY.value = boxed({ height: 72, width: 300 })
  PILL.value       = pill ? boxed(pill) : undefined
  const widget     = mount(defineComponent({ setup: () => ({ family: useFamily() }), template: '<div />' }))
  await flushPromises()
  const { dock } = widget.vm.family
  return { card: dock.card.value, key: dock.key.value }
}

describe('where the filter’s key and the card a mark opens stand', () => {
  test('docks the two in the window’s lower right corner where the page lays no outline', async () => {
    expect(await docked(1024, null)).toMatchObject({
      card: {
        '--tm-key-height' : '72px',
        '--tm-swell-x'    : '12px',
        left              : '668px',
        paddingBottom     : '88px',
        width             : '340px',
        zIndex            : 'calc(var(--vp-z-index-local-nav) + 1)'
      },
      key: { bottom: 'var(--tm-space-24)', right: '36px', zIndex: 'calc(var(--vp-z-index-local-nav) + 2)' }
    })
  })

  test('centers the two on the outline’s margin, the card as wide as the margin', async () => {
    expect(await docked(1920, { height: 600, width: 360, x: 1500, y: 0 })).toMatchObject({
      card : { '--tm-swell-x': '22px', left: '1500px', width: '360px' },
      key  : { right: '90px' }
    })
  })

  test('keeps the two inside the window’s corner where the margin centers them past it', async () => {
    expect(await docked(1920, { height: 600, width: 256, x: 1640, y: 0 })).toMatchObject({
      card : { left: '1564px', width: '340px' },
      key  : { right: '36px' }
    })
  })

  test('holds the card as wide as its widest row where the key and the margin are narrower', async () => {
    expect(await docked(390, null)).toMatchObject({ card: { left: '34px', width: '340px' } })
  })

  test('lifts the card’s foot clear of the figure pill over the key, by the pill’s height and its '
     + 'rise', async () => {
    expect(await docked(1024, null, { height: 27, width: 180 }))
      .toMatchObject({ card: { paddingBottom: '123px' } })
  })

  test('seats the page filter’s head as the key it measures, standing where it sets the key', async () => {
    const head = (await mounted()).get<HTMLElement>('[data-filter=head]').element
    expect([unrefElement(FILTER_KEY) === head, head.style.bottom]).toStrictEqual([true, 'var(--tm-space-24)'])
  })
})
