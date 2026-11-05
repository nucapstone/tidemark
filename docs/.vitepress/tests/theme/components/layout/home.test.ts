// @vitest-environment happy-dom
import { describe, expect, it, vi }    from 'vitest'
import { type StyleValue, type VNode } from 'vue'

import { HOME }       from '../../../../lib/shared/site/constants.ts'
import { Contours }   from '../../../../theme/components/front/contours/contours.tsx'
import { Marquee }    from '../../../../theme/components/front/strip/marquee.tsx'
import { Home }       from '../../../../theme/components/layout/home.tsx'
import { Wordmark }   from '../../../../theme/shared/marks.tsx'
import { declaredBy } from '../../../common/sheet/declared.ts'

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
/**
 * The words a node renders, from its own text or its children's.
 */
const textOf  = (node: VNode | string | undefined): string => {
  if (typeof node === 'string') return node
  return typeof node?.children === 'string'
    ? node.children
    : (node?.children as (VNode | string)[] | undefined)?.map(textOf).join('') ?? ''
}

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
    expect([root.type, String(classOf(root)).split(' ')[0]]).toStrictEqual(['main', 'VPHome'])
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
    expect([textOf((opening!.children as VNode[])[0]), strip!.type])
      .toStrictEqual(['Two ways to establish an elevation.', Marquee])
  })

  it('asks the question first, then sets the two ways of answering it side by side', () => {
    const [opening]   = page().parts[2]!.children as VNode[]
    const [ask, ways] = opening!.children as VNode[]
    const sides       = (ways!.children as VNode[]).flat().map(side => textOf((side.children as VNode[])[0]))
    expect([ask!.type, sides]).toStrictEqual(['p', ['Today', 'This project asks']])
  })

  it('closes on the page’s own words, set as the default theme sets a home page’s', () => {
    const content = page().parts[3]!
    const words   = (content.children as Slots).default!()
    expect([(content.type as { name: string }).name, (words.type as { name: string }).name])
      .toStrictEqual(['VPHomeContent', 'Content'])
  })
})

/**
 * What the question lays beneath its words, as its own style declares it.
 */
const laid = (): ReturnType<typeof declaredBy> =>
  declaredBy(((page().parts[2]!.children as VNode[])[0]!.props!.style) as StyleValue)

describe('the ground the question lays', () => {
  it('sets the question on the page’s own ground rather than on the sheer surface', async () => {
    const [ground] = (await laid())['border-image-source']!.reads
    expect(ground).toBe('--vp-c-bg')
  })

  it('eases the page’s own ground out past the question’s last line, filling the ground it lays', async () => {
    const laying = await laid()
    const eased  = laying['border-image-outset']!.reads.at(-1)
    expect([laying['border-image-source']!.reads.at(-1), laying['border-image-slice']!.values])
      .toStrictEqual([eased, ['fill']])
  })
})
