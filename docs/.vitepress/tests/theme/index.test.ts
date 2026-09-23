import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, h, isVNode }   from 'vue'

import { FIGURE }        from '../../lib/config/placements.ts'
import { GLOSSARY_TERM } from '../../lib/glossary/entries.ts'
import { Contours }      from '../../theme/components/contours.ts'
import theme             from '../../theme/index.ts'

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

const classOf = (node: VNode | null | undefined): unknown => node?.props?.class

type Setup = (props: { name: string }, context: { slots: { default?: () => VNode[] } }) => () => VNode | null

function registered(name: string, words?: () => VNode[]): VNode | null {
  let held: { setup: Setup } | undefined
  theme.enhanceApp!({
    app: { component: (named: string, given: never) => { if (named === FIGURE) held = given } }
  } as never)
  return held!.setup({ name }, { slots: words ? { default: words } : {} })()
}

const slots = (): Record<string, () => VNode> =>
  (theme.Layout() as VNode & { children: Record<string, () => VNode> }).children

describe('the theme', () => {
  it('extends the default theme rather than replacing it', () => {
    expect(theme.extends).toBe(DefaultTheme)
    expect((theme.Layout() as VNode).type).toBe(DefaultTheme.Layout)
  })

  it.each([
    { alt: 'tidemark', slot: 'home-hero-info-before', stands: 'wordmark' },
    { alt: 'tidemark', slot: 'nav-bar-title-before',  stands: 'monogram' }
  ])('sets the $stands in the $slot slot, named for a screen reader', ({ alt, slot }) => {
    const mark = slots()[slot]!()
    expect(isVNode(mark)).toBe(true)
    expect(mark.type).toBe('img')
    expect(mark.props).toMatchObject({ alt })
    // Vite inlines an asset this small, so the source is the drawing itself rather than a path.
    expect(mark.props?.src).toContain('svg')
  })

  it('leaves the monogram out of the hero, since the wordmark leads it', () => {
    expect(slots()['home-hero-image']).toBeUndefined()
  })

  it('lays the water behind the hero, which is what the splash opens on', () => {
    expect(slots()['home-hero-before']!().type).toBe(Contours)
  })
})

describe('what a page closes on', () => {
  it('closes a page that takes one error source on the rail of the other three', () => {
    open.frontmatter  = { closing: 'sources' }
    open.relativePath = 'related-work/gauge.md'
    const rail        = slots()['doc-after']!()
    expect(classOf(rail)).toBe('tm-sources')
  })

  it('closes an ordinary page on nothing', () => {
    open.frontmatter  = {}
    open.relativePath = 'sources/stations.md'
    expect(slots()['doc-after']!()).toBeNull()
  })
})

describe('the front page', () => {
  it('opens on the question itself, then carries the strip beneath it', () => {
    const [opening, figure] = slots()['home-hero-after']!().children as VNode[]
    expect(classOf(opening)).toBe('tm-opening tm-two-ways')
    expect(figure!.type).toBe('figure')
  })

  it('asks the question first, then sets the two ways of answering it side by side', () => {
    const [opening]   = slots()['home-hero-after']!().children as VNode[]
    const [ask, ways] = opening!.children as VNode[]
    expect(classOf(ask)).toBe('tm-ask')
    const sides = (ways!.children as VNode[]).map(classOf)
    expect(sides).toStrictEqual(['tm-way tm-way-now', 'tm-way tm-way-asks'])
  })

  it('carries the strip beneath them, with its key in a caption below it', () => {
    const [, figure]       = slots()['home-hero-after']!().children as VNode[]
    const [plate, caption] = figure!.children as VNode[]
    expect(plate!.props!.innerHTML).toContain('<svg')
    expect(caption!.type).toBe('figcaption')
    const [rack] = caption!.children as VNode[]
    expect(classOf(rack)).toBe('tr tm-key-rack')
  })
})

describe('what the theme hands the renderer', () => {
  it('registers the word the glossary explains and the drawing a section carries', () => {
    const named: string[] = []
    theme.enhanceApp!({ app: { component: (name: string) => named.push(name) } } as never)
    expect(named).toStrictEqual([GLOSSARY_TERM, FIGURE])
  })

  it('draws whichever figure the rule that placed it named', () => {
    const figure = registered('identity')
    expect(classOf(figure)).toBe('tr tm-opening tm-identity')
  })

  it('draws nothing for a name no drawing answers to, rather than an empty frame', () => {
    expect(registered('a drawing the theme has never had')).toBeNull()
  })

  it('hands a drawing that wraps its section the section’s own words', () => {
    const words = [h('p', {}, 'The section’s own words.')]
    const cards = registered('inputs', () => words)
    expect((cards!.children as VNode[]).at(-1)).toBe(words[0])
  })
})
