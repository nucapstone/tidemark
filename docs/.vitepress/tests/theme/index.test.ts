// @vitest-environment happy-dom
import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, h }            from 'vue'

import { FIGURE }        from '../../lib/config/placements.ts'
import { GLOSSARY_TERM } from '../../lib/glossary/entries.ts'
import { HOME }          from '../../lib/shared/site/constants.ts'
import { Layout }        from '../../theme/components/layout/layout.ts'
import { useOctober }    from '../../theme/components/layout/season.ts'
import theme             from '../../theme/index.ts'

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({
  VPHomeContent : { name: 'VPHomeContent' },
  VPHomeHero    : { name: 'VPHomeHero' },
  default       : { Layout: { name: 'Layout' } }
}))
vi.mock('../../theme/components/layout/season.ts', () => ({ useOctober: vi.fn<() => void>() }))
// VitePress resolves an address against the site's own base only inside a build.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

type Setup = (props: { name: string }, context: { slots: { default?: () => VNode[] } }) => () => VNode | null

function registered(name: string, words?: () => VNode[]): VNode | null {
  let held: { setup: Setup } | undefined
  theme.enhanceApp!({
    app: { component: (named: string, given: never) => { if (named === FIGURE) held = given } }
  } as never)
  return held!.setup({ name }, { slots: words ? { default: words } : {} })()
}

describe('the theme', () => {
  it('extends the default theme with the site’s own layout, rather than replacing it', () => {
    expect(theme.extends).toBe(DefaultTheme)
    expect(theme.Layout).toBe(Layout)
  })

  it('marks the page’s root through October from its own setup, once for every page', () => {
    theme.setup!()
    expect(useOctober).toHaveBeenCalledOnce()
  })
})

describe('what the theme hands the renderer', () => {
  it('registers the word the glossary explains, the drawing a section carries, and the front page', () => {
    const named: string[] = []
    theme.enhanceApp!({ app: { component: (name: string) => named.push(name) } } as never)
    expect(named).toStrictEqual([GLOSSARY_TERM, FIGURE, HOME])
  })

  it('draws whichever figure the rule that placed it named', () => {
    const figure = registered('identity')
    expect(figure?.props?.class).toBe('tr tm-opening tm-identity')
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

describe('the address a jump within the page names', () => {
  it('becomes the document’s target, the entry keeping the state the router left it', () => {
    theme.enhanceApp!({ app: { component: () => null } } as never)
    history.replaceState({ scrollPosition: 12 }, '', '/page#footnote-a')
    const replace = vi.spyOn(location, 'replace').mockImplementation(() => { history.replaceState(null, '') })
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(replace).toHaveBeenCalledWith(location.href)
    expect(history.state).toStrictEqual({ scrollPosition: 12 })
  })

  it('is left alone where the address names no fragment, since replaying it would reload the page', () => {
    theme.enhanceApp!({ app: { component: () => null } } as never)
    history.replaceState(null, '', '/page')
    const replace = vi.spyOn(location, 'replace').mockReturnValue()
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(replace).not.toHaveBeenCalled()
  })
})
