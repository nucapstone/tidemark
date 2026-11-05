import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, h, isVNode }   from 'vue'
import { renderToString }           from 'vue/server-renderer'

import { Layout }   from '../../../../theme/components/layout/layout.tsx'
import { NotFound } from '../../../../theme/components/orbit/not-found.tsx'
import { Figure }   from '../../../../theme/components/provenance/stamp.tsx'

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({ default: { Layout: { name: 'Layout' } } }))

const open = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown>, relativePath: '' }))

vi.mock('vitepress', () => ({
  withBase : (path: string) => `/under${path}`,
  useData  : () => ({
    frontmatter : { value: open.frontmatter },
    page        : { value: { relativePath: open.relativePath } }
  })
}))

const slots = (): Record<string, () => VNode> =>
  (Layout() as VNode & { children: Record<string, () => VNode> }).children

describe('the layout', () => {
  it('fills the default theme’s own layout rather than replacing it', () => {
    expect(Layout().type).toBe(DefaultTheme.Layout)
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

  it('fills the page a missing address reaches with the site’s own, in place of the default theme’s, loaded as a chunk '
   + 'of its own the server still renders', async () => {
    expect(await renderToString(slots()['not-found']!())).toBe(await renderToString(h(NotFound)))
  })
})

describe('what a page closes on', () => {
  it('closes a page that takes one error source on a rail of the other three, a landmark holding its stamp too', () => {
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
