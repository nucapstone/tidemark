import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, isVNode }      from 'vue'

import theme from '../../theme/index.ts'

// The default theme resolves virtual modules only a VitePress build provides, so `site:build`
// proves the real one loads and this suite pins what the theme adds to it.
vi.mock('vitepress/theme-without-fonts', () => ({ default: { Layout: { name: 'Layout' } } }))

describe('the theme', () => {
  it('extends the default theme rather than replacing it', () => {
    expect(theme.extends).toBe(DefaultTheme)
  })

  it('sets the monogram beside the front page\u2019s hero as decoration a screen reader skips', () => {
    const layout = theme.Layout() as VNode & { children: Record<string, () => VNode> }
    const mark   = layout.children['home-hero-image']!()
    expect(mark.type).toBe('img')
    expect(mark.props).toMatchObject({ alt: '', class: 'image-src' })
    // Vite inlines an asset this small, so the source is the drawing itself rather than a path to it.
    expect(mark.props?.src).toMatch(/svg/u)
  })

  it('sets the wordmark ahead of the navigation bar title, named for a screen reader', () => {
    const layout = theme.Layout() as VNode & { children: Record<string, () => VNode> }
    const mark   = layout.children['nav-bar-title-before']!()
    expect(layout.type).toBe(DefaultTheme.Layout)
    expect(isVNode(mark)).toBe(true)
    expect(mark.type).toBe('img')
    expect(mark.props).toMatchObject({ alt: 'tidemark', class: 'logo' })
    expect(mark.props?.src).toMatch(/title.*\.svg$/u)
  })
})
