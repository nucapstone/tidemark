import { describe, expect, it, vi } from 'vitest'
import { type VNode }               from 'vue'

import { HOME }     from '../../../../lib/shared/site/constants.ts'
import { Contours } from '../../../../theme/components/front/contours/contours.ts'
import { Marquee }  from '../../../../theme/components/front/strip/marquee.ts'
import { Home }     from '../../../../theme/components/layout/home.ts'
import { Wordmark } from '../../../../theme/shared/marks.ts'

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({
  VPHomeContent : { name: 'VPHomeContent' },
  VPHomeHero    : { name: 'VPHomeHero' },
  default       : { Layout: { name: 'Layout' } }
}))

vi.mock('vitepress', () => ({
  Content  : { name: 'Content' },
  withBase : (path: string) => `/under${path}`,
  useData  : () => ({ frontmatter: { value: {} }, page: { value: { relativePath: 'index.md' } } })
}))

const classOf = (node: VNode | null | undefined): unknown => node?.props?.class

type Slots = Record<string, () => VNode>

/**
 * The front page as it renders, beside its parts in the order it lays them.
 */
function page(): { parts: VNode[], root: VNode } {
  const root = (Home.setup as () => () => VNode)()()
  return { parts: root.children as VNode[], root }
}

describe('the front page', () => {
  it('takes the name of the home layout, which the default theme renders in place of its own', () => {
    expect(Home.name).toBe(HOME)
  })

  it('sets every part of the page inside its main landmark', () => {
    const { root } = page()
    expect([root.type, classOf(root)]).toStrictEqual(['main', 'VPHome'])
  })

  it('lays the water behind the hero, which is what the splash opens on', () => {
    expect(page().parts[0]!.type).toBe(Contours)
  })

  it('heads the hero with the wordmark as the page’s one heading', () => {
    const hero    = page().parts[1]!
    const heading = (hero.children as Slots)['home-hero-info-before']!()
    expect([(hero.type as { name: string }).name, heading.type, (heading.children as VNode[])[0]!.type])
      .toStrictEqual(['VPHomeHero', 'h1', Wordmark])
  })

  it('leaves the monogram out of the hero, since the wordmark leads it', () => {
    expect((page().parts[1]!.children as Slots)['home-hero-image']).toBeUndefined()
  })

  it('opens on the question itself, then carries the strip beneath it', () => {
    const [opening, strip] = page().parts[2]!.children as VNode[]
    expect(classOf(opening)).toBe('tm-opening tm-two-ways')
    expect(strip!.type).toBe(Marquee)
  })

  it('asks the question first, then sets the two ways of answering it side by side', () => {
    const [opening]   = page().parts[2]!.children as VNode[]
    const [ask, ways] = opening!.children as VNode[]
    expect(classOf(ask)).toBe('tm-ask')
    const sides = (ways!.children as VNode[]).map(classOf)
    expect(sides).toStrictEqual(['tm-way tm-way-now', 'tm-way tm-way-asks'])
  })

  it('closes on the page’s own words, set as the default theme sets a home page’s', () => {
    const content = page().parts[3]!
    const words   = (content.children as Slots).default!()
    expect([(content.type as { name: string }).name, (words.type as { name: string }).name])
      .toStrictEqual(['VPHomeContent', 'Content'])
  })
})
