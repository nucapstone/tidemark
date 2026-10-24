// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h, nextTick }          from 'vue'

const page = vi.hoisted(() => ({ relativePath: '' }))

/**
 * VitePress resolves an address against the site's own base only inside a
 * build, and hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', () => ({
  useData  : () => ({ page: { value: page } }),
  withBase : (path: string) => `/under${path}`
}))

import { TABLES, routeOf } from '../../../../lib/shared/holdings.ts'
import { TableRail }       from '../../../../theme/components/tables/rail.ts'
import { frames, test }    from '../../../common/mounting.ts'

page.relativePath = TABLES.at(-1)!.page
const STOPS = TABLES.filter(table => table.page === page.relativePath)
/**
 * How far down the window each stop's heading stands once a reader has
 * scrolled past the first two.
 */
const TOPS = STOPS.map((_, index) => index < 2 ? 0 : 768)

describe('the rail of a page\'s tables', () => {
  test('sets a stop for each table its page sets out, going to that table\'s section, over the page\'s words', () => {
    const rail = mount(TableRail, { slots: { default: () => [h('p', 'The tables.')] } })
    expect([rail.findAll('.tm-rail-stop').map(stop => stop.attributes('href')), rail.get('p').text()])
      .toStrictEqual([STOPS.map(table => `/under${routeOf(table)}`), 'The tables.'])
  })

  test('glides its pill to the last table whose heading a reader has scrolled past', async () => {
    const rail     = mount(TableRail, { attachTo: document.body })
    const headings = STOPS.map((table, index) => {
      const heading = Object.assign(document.createElement('h3'), { id: table.anchor })
      heading.getBoundingClientRect = () => ({ top: TOPS[index] } as DOMRect)
      document.body.append(heading)
      return heading
    })
    globalThis.dispatchEvent(new Event('scroll'))
    frames(1 / 60)
    await nextTick()
    expect([rail.get('.tm-rail-here').attributes('href'), rail.get('nav').attributes('style')])
      .toStrictEqual([`/under${routeOf(STOPS[1]!)}`, `--tm-rail-at: 1; --tm-rail-stops: ${STOPS.length};`])
    for (const heading of headings) heading.remove()
  })
})
