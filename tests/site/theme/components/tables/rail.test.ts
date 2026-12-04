// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h, nextTick }          from 'vue'

const page = vi.hoisted(() => ({ relativePath: '' }))

vi.hoisted(() => vi.resetModules())

/**
 * VitePress resolves an address against the site's own base only inside a
 * build, and hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', () => ({
  useData  : () => ({ page: { value: page } }),
  withBase : (path: string) => `/under${path}`
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { TABLES, routeOf } from '../../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { TableRail }       from '../../../../../docs/.vitepress/theme/components/tables/rail.tsx'
import { frames, test }    from '../../../common/harness/mounting.ts'

page.relativePath = TABLES.at(-1)!.page
const STOPS = TABLES.filter(table => table.page === page.relativePath)
/**
 * The style the rail's pill takes standing at the stop `at`, one stop wide.
 */
const pill = (at: number): string =>
  `translate: calc(${at} * (100% + var(--tm-space-6))) 0; width: calc((100% - ${STOPS.length + 1} * var(--tm-space-6)) / ${STOPS.length});`

describe('the rail of a page\'s tables', () => {
  test('sets a stop for each table its page sets out, going to that table\'s section, over the page\'s words', () => {
    const rail = mount(TableRail, { slots: { default: () => [h('p', 'The tables.')] } })
    expect([rail.findAll('nav a').map(stop => stop.attributes('href')), rail.get('p').text()])
      .toStrictEqual([STOPS.map(table => `/under${routeOf(table)}`), 'The tables.'])
  })

  test('glides its pill to the last table whose heading a reader has scrolled past, once the page scrolls', async () => {
    const rail = mount(TableRail, { attachTo: document.body })
    const tops = STOPS.map(() => 768)
    for (const [index, table] of STOPS.entries()) {
      const heading = Object.assign(document.createElement('h3'), { id: table.anchor })
      heading.getBoundingClientRect = () => ({ top: tops[index] } as DOMRect)
      document.body.append(heading)
    }
    const here = async (): Promise<(string | undefined)[]> => {
      frames(1 / 60)
      await nextTick()
      return [rail.get('[aria-current="location"]').attributes('href'), rail.get('nav > span').attributes('style')]
    }
    const opened = await here()
    vi.mocked(requestAnimationFrame).mockClear()
    tops.fill(0, 0, 2)
    globalThis.dispatchEvent(new Event('scroll'))
    expect(requestAnimationFrame).toHaveBeenCalledOnce()
    expect([opened, await here()]).toStrictEqual([
      [`/under${routeOf(STOPS[0]!)}`, pill(0)],
      [`/under${routeOf(STOPS[1]!)}`, pill(1)]
    ])
  })
})
