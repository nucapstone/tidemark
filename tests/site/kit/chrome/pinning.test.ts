// @vitest-environment happy-dom
import { usePinned }                         from '@tidemark/kit/chrome'
import { mount }                             from '@vue/test-utils'
import { describe, expect }                  from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

/**
 * One of the default theme's bars at the top of the page, positioned as the
 * theme positions it at some width, reaching down to `bottom` and `tall`
 * pixels tall.
 */
interface Bar {
  bottom   : number
  position : string
  tall     : number
  display? : string
}

/**
 * The navigation bar as the default theme fixes it from `60rem` up.
 */
const FIXED: Bar = { bottom: 64, position: 'fixed', tall: 64 }
/**
 * The bar naming the page's sections, stuck beneath the navigation bar.
 */
const STICKY: Bar = { bottom: 113, position: 'sticky', tall: 49 }
/**
 * A block pinned beneath the default theme's bars, reading out where it stands
 * and whether it has stuck.
 */
const PINNED = defineComponent({
  setup() {
    const block = ref<HTMLElement>()
    const pin   = usePinned(block)
    return () => h('div', { class: 'holder' }, [
      h('div', { 'data-stuck': String(pin.stuck.value), 'data-top': pin.top.value, 'ref': block })
    ])
  }
})

/**
 * Lays the default theme's navigation bar and its sections bar on the page.
 */
function barred(nav?: Bar, local?: Bar): void {
  for (const [name, bar] of [['VPNav', nav], ['VPLocalNav', local]] as const) {
    if (!bar) continue
    const element         = document.createElement('div')
    element.className     = name
    element.style.cssText = `position: ${bar.position}; display: ${bar.display ?? 'block'}`
    Object.defineProperty(element, 'offsetHeight', { value: bar.tall })
    element.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: bar.tall, width: 0, x: 0, y: bar.bottom - bar.tall })
    document.body.append(element)
  }
}

/**
 * Sets an element's top `y` pixels down the window.
 */
function place(element: Element, y: number): void {
  element.getBoundingClientRect = () => DOMRect.fromRect({ height: 40, width: 0, x: 0, y })
}

const top = (pinned: ReturnType<typeof mount>): string | undefined =>
  pinned.find('[data-top]').attributes('data-top')

describe('a block pinned beneath the site’s bars', () => {
  test.for([
    { expected: '0',   local: undefined, nav: undefined },
    { expected: '64',  local: undefined, nav: FIXED     },
    { expected: '113', local: STICKY,    nav: FIXED     },
    { expected: '49',  local: STICKY,    nav: { ...FIXED, position: 'relative' } },
    { expected: '64',  local: { ...STICKY, display: 'none' }, nav: FIXED }
  ])('stands $expected pixels down beneath the bars that stay in place', async ({ expected, local, nav }) => {
    barred(nav, local)
    const pinned = mount(PINNED, { attachTo: document.body })
    await nextTick()
    expect(top(pinned)).toBe(expected)
  })

  test('sticks once its top meets that line while the block holding it runs on past it', async () => {
    barred({ bottom: 64, position: 'fixed', tall: 64 })
    const pinned = mount(PINNED, { attachTo: document.body })
    const block  = pinned.find('[data-top]').element
    const stuck = async (at: number, holder: number): Promise<string | undefined> => {
      place(block, at)
      place(block.parentElement!, holder)
      window.dispatchEvent(new Event('scroll'))
      await nextTick()
      return pinned.find('[data-stuck]').attributes('data-stuck')
    }
    expect([await stuck(200, 200), await stuck(64, -300), await stuck(-40, -600)]).toStrictEqual(['false', 'true', 'false'])
  })
})
