import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, isVNode }      from 'vue'

import { Contours }     from '../../../../theme/components/front/contours/contours.ts'
import { Marquee }      from '../../../../theme/components/front/strip/marquee.ts'
import { Layout }       from '../../../../theme/components/layout/layout.ts'
import { Wordmark }     from '../../../../theme/components/layout/marks.ts'
import { MotionSwitch } from '../../../../theme/components/layout/motion.ts'
import { NotFound }     from '../../../../theme/components/orbit/not-found.ts'
import { reloading }    from '../../../common/harness/mounting.ts'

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

reloading()

const classOf = (node: VNode | null | undefined): unknown => node?.props?.class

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

  it('heads the hero with the wordmark', () => {
    expect(slots()['home-hero-info-before']!().type).toBe(Wordmark)
  })

  it('leaves the monogram out of the hero, since the wordmark leads it', () => {
    expect(slots()['home-hero-image']).toBeUndefined()
  })

  it('lays the water behind the hero, which is what the splash opens on', () => {
    expect(slots()['home-hero-before']!().type).toBe(Contours)
  })

  it('sets the switch that holds and plays the drawings at the bar’s end, after '
   + 'the default theme’s own', () => {
    expect(slots()['nav-bar-content-after']!().type).toBe(MotionSwitch)
  })

  it('fills the page a missing address reaches with the site’s own, in place of the default theme’s', () => {
    expect(slots()['not-found']!().type).toBe(NotFound)
  })
})

describe('what a page closes on', () => {
  it('closes a page that takes one error source on the rail of the other three', () => {
    open.frontmatter  = { closing: 'sources' }
    open.relativePath = 'studies/gauge.md'
    const rail        = slots()['doc-after']!()
    expect(classOf(rail)).toBe('tm-sources')
  })

  it('closes an ordinary page on nothing', () => {
    open.frontmatter  = {}
    open.relativePath = 'data/stations.md'
    expect(slots()['doc-after']!()).toBeNull()
  })
})

describe('the front page', () => {
  it('opens on the question itself, then carries the strip beneath it', () => {
    const [opening, strip] = slots()['home-hero-after']!().children as VNode[]
    expect(classOf(opening)).toBe('tm-opening tm-two-ways')
    expect(strip!.type).toBe(Marquee)
  })

  it('asks the question first, then sets the two ways of answering it side by side', () => {
    const [opening]   = slots()['home-hero-after']!().children as VNode[]
    const [ask, ways] = opening!.children as VNode[]
    expect(classOf(ask)).toBe('tm-ask')
    const sides = (ways!.children as VNode[]).map(classOf)
    expect(sides).toStrictEqual(['tm-way tm-way-now', 'tm-way tm-way-asks'])
  })
})
