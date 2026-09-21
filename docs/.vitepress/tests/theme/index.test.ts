import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, isVNode }      from 'vue'

import { FIGURE }   from '../../lib/config/placements.ts'
import { Contours } from '../../theme/components/contours.ts'
import theme        from '../../theme/index.ts'

// The default theme resolves virtual modules only a VitePress build provides, so `site:build`
// proves the real one loads and this suite pins what the theme adds to it.
vi.mock('vitepress/theme-without-fonts', () => ({ default: { Layout: { name: 'Layout' } } }))

/** The page VitePress would be rendering, which the closing slot reads off the frontmatter. */
const open = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown>, relativePath: '' }))

vi.mock('vitepress', () => ({
  useData  : () => ({
    frontmatter : { value: open.frontmatter },
    page        : { value: { relativePath: open.relativePath } }
  }),
  withBase : (path: string) => `/under${path}`
}))

const slots = (): Record<string, () => VNode> =>
  (theme.Layout() as VNode & { children: Record<string, () => VNode> }).children

/** The figure component the theme registers, rendered for one drawing's name. */
function registered(name: string): VNode | null {
  let held: { setup: (props: { name: string }) => () => VNode | null } | undefined
  theme.enhanceApp!({
    app : { component: (named: string, given: never) => { if (named === FIGURE) held = given } }
  } as never)
  return held!.setup({ name })()
}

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
    expect(mark.props?.src).toMatch(/svg/u)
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
    open.frontmatter = { closing: 'sources' }
    open.relativePath = 'related-work/gauge.md'
    const rail = slots()['doc-after']!()
    expect((rail.props as { class: string }).class).toBe('tm-sources')
  })

  // Most pages ask for no drawing, and a page that asks for none closes on nothing.
  it('closes an ordinary page on nothing', () => {
    open.frontmatter = {}
    open.relativePath = 'sources/stations.md'
    expect(slots()['doc-after']!()).toBeNull()
  })
})

describe('the front page', () => {
  it('opens on the question itself, then carries the strip beneath it', () => {
    const [opening, figure] = slots()['home-hero-after']!().children as VNode[]
    expect((opening!.props as { class: string }).class).toBe('tm-opening tm-two-ways')
    expect(figure!.type).toBe('figure')
  })

  it('asks the question first, then sets the two ways of answering it side by side', () => {
    const [opening]   = slots()['home-hero-after']!().children as VNode[]
    const [ask, ways] = opening!.children as VNode[]
    expect((ask!.props as { class: string }).class).toBe('tm-ask')
    const sides = (ways!.children as VNode[]).map(way => (way.props as { class: string }).class)
    expect(sides).toStrictEqual(['tm-way tm-way-now', 'tm-way tm-way-asks'])
  })

  it('carries the strip beneath them, with its key in a caption below it', () => {
    const [, figure]       = slots()['home-hero-after']!().children as VNode[]
    const [plate, caption] = figure!.children as VNode[]
    expect((plate!.props as { innerHTML: string }).innerHTML).toContain('<svg')
    expect(caption!.type).toBe('figcaption')
  })

  it('hands the key a way to light one source on the strip, and starts with none lit', () => {
    const [, figure]       = slots()['home-hero-after']!().children as VNode[]
    const [plate, caption] = figure!.children as VNode[]
    const [rack]           = caption!.children as VNode[]
    expect((plate!.props as { 'data-lit': string })['data-lit']).toBe('')
    expect(typeof (rack!.props as { lit: unknown }).lit).toBe('function')
  })

  it('lights the source the key names on the strip, and puts it out again', () => {
    const plate = (): VNode => {
      const [, figure] = slots()['home-hero-after']!().children as VNode[]
      const [drawn]    = figure!.children as VNode[]
      return drawn!
    }
    const [, figure]  = slots()['home-hero-after']!().children as VNode[]
    const [, caption] = figure!.children as VNode[]
    const [rack]      = caption!.children as VNode[]
    const light       = (rack!.props as { lit: (name: string | null) => void }).lit
    light('gauge')
    expect((plate().props as { 'data-lit': string })['data-lit']).toBe('gauge')
    light(null)
    expect((plate().props as { 'data-lit': string })['data-lit']).toBe('')
  })
})

describe('what the theme hands the renderer', () => {
  it('registers the word the glossary explains and the drawing a section carries', () => {
    const named: string[] = []
    theme.enhanceApp!({ app: { component: (name: string) => named.push(name) } } as never)
    expect(named).toStrictEqual(['GlossaryTerm', FIGURE])
  })

  it('draws whichever figure the rule that placed it named', () => {
    const figure = registered('identity')
    expect((figure!.props as { class: string }).class).toBe('tm-opening tm-identity')
  })

  it('draws nothing for a name no drawing answers to, rather than an empty frame', () => {
    expect(registered('a drawing the theme has never had')).toBeNull()
  })
})
