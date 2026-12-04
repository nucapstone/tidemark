// @vitest-environment happy-dom
import { flushPromises, mount }             from '@vue/test-utils'
import DefaultTheme                         from 'vitepress/theme-without-fonts'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { Suspense, type VNode, h, isVNode } from 'vue'
import { renderToString }                   from 'vue/server-renderer'

import { READY, SPLASH }  from '../../../../../docs/.vitepress/lib/shared/site/constants.ts'
import { Layout, filled } from '../../../../../docs/.vitepress/theme/components/layout/layout.tsx'
import { NotFound }       from '../../../../../docs/.vitepress/theme/components/orbit/not-found.tsx'
import { Figure }         from '../../../../../docs/.vitepress/theme/components/provenance/stamp.tsx'
import { test }           from '../../../common/harness/mounting.ts'

/**
 * The gates a planted component waits on before it loads, the outer one and
 * the one it holds inside it, which a test opens one at a time, and whether
 * the page was marked ready when the inner one mounted.
 */
const gates = vi.hoisted(() => ({ inner: Promise.withResolvers<void>(), outer: Promise.withResolvers<void>(), seen: [] as boolean[] }))

vi.hoisted(() => vi.resetModules())

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', async () => {
  const vue   = await import('vue')
  const inner = vue.defineAsyncComponent(async () => {
    await gates.inner.promise
    return vue.defineComponent(() => {
      vue.onMounted(() => { gates.seen.push(document.documentElement.dataset.ready !== undefined) })
      return () => vue.h('p', { id: 'inner' })
    })
  })
  const outer = vue.defineAsyncComponent(async () => {
    await gates.outer.promise
    return () => vue.h('main', [vue.h(inner)])
  })
  return { default: { Layout: () => vue.h(outer) } }
})

// The rule reads the theme's sidebar module, which reads the VitePress client only a VitePress build provides.
vi.mock('../../../../../docs/.vitepress/theme/components/layout/rule.tsx', () => ({
  SidebarRule: () => h('button', { class: 'tm-rule' })
}))

const open = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown>, relativePath: '' }))

vi.mock('vitepress', () => ({
  withBase : (path: string) => `/under${path}`,
  useData  : () => ({
    frontmatter : { value: open.frontmatter },
    page        : { value: { relativePath: open.relativePath } }
  })
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress/theme-without-fonts')
  vi.doUnmock('../../../../../docs/.vitepress/theme/components/layout/rule.tsx')
  vi.doUnmock('vitepress')
  vi.resetModules()
})

const slots = (): Record<string, () => VNode> =>
  (filled() as VNode & { children: Record<string, () => VNode> }).children

describe('the layout', () => {
  it('fills the default theme’s own layout rather than replacing it, under a suspense boundary', () => {
    expect([Layout().type, filled().type]).toStrictEqual([Suspense, DefaultTheme.Layout])
  })

  it('sets the monogram in the bar, named for a screen reader', () => {
    const mark = slots()['nav-bar-title-before']!()
    expect(isVNode(mark)).toBe(true)
    expect(mark.type).toBe('img')
    expect(mark.props).toMatchObject({ alt: 'tidemark' })
    // Vite inlines the monogram, so its source is an SVG's data address.
    expect(mark.props?.src).toContain('svg')
  })

  it('fills no slot of the default theme’s home page, which the site’s own front page replaces', () => {
    expect(Object.keys(slots()).filter(name => name.startsWith('home-'))).toStrictEqual([])
  })

  it('sets the switch that holds and plays the drawings at the bar’s end, after '
   + 'the default theme’s own, loaded as a chunk of its own the server still renders', async () => {
    expect(await renderToString(slots()['nav-bar-content-after']!())).toContain('aria-label="Moving drawings"')
  })

  it('fills the page a missing address reaches with the site’s own, in place of the default theme’s, which the server '
   + 'renders whole', async () => {
    expect(await renderToString(slots()['not-found']!())).toBe(await renderToString(h(NotFound)))
  })
})

describe('what a page closes on', () => {
  it('closes a page that takes one error source on a rail of the other three, set in a landmark', () => {
    open.frontmatter  = { closing: 'sources' }
    open.relativePath = 'studies/gauge.md'
    const landmark    = slots()['doc-after']!()
    const [rail]      = landmark.children as VNode[]
    expect([landmark.type, landmark.props, rail!.type, rail!.props]).toStrictEqual([
      'section', { 'aria-label': 'Where this page leads' }, Figure, { at: 'studies/gauge.md', name: 'sources' }
    ])
  })

  it('closes an ordinary page on nothing', () => {
    open.frontmatter  = {}
    open.relativePath = 'data/stations.md'
    expect(slots()['doc-after']!()).toBeNull()
  })
})

describe('what a page opens beside', () => {
  it.each([
    { frontmatter: { pageClass: SPLASH }, rule: '<button class="tm-rule"></button>', where: 'the rule on a splash' },
    { frontmatter: {}, rule: '<!---->', where: 'nothing on an ordinary page' }
  ])('sets $where at the layout’s top', async ({ frontmatter, rule }) => {
    open.frontmatter = frontmatter
    expect(await renderToString(h(() => slots()['layout-top']!()))).toBe(rule)
  })
})

describe('marking the page ready', () => {
  test('marks the page ready only once a late component and the late one inside it have rendered', async () => {
    document.documentElement.removeAttribute(READY)
    const page  = mount(Layout, { attachTo: document.body })
    const ready = () => [document.documentElement.hasAttribute(READY), page.find('#inner').exists()]
    await flushPromises()
    expect(ready()).toStrictEqual([false, false])
    gates.outer.resolve()
    await flushPromises()
    expect(ready()).toStrictEqual([false, false])
    gates.inner.resolve()
    await flushPromises()
    expect(ready()).toStrictEqual([true, true])
    expect(gates.seen, 'the mark waits on the late component’s mounted hook').toStrictEqual([false])
  })
})
