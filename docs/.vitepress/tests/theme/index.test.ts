// @vitest-environment happy-dom
import { mount }                         from '@vue/test-utils'
import DefaultTheme                      from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi }      from 'vitest'
import { type Component, type VNode, h } from 'vue'

import { FIGURE, STAMP } from '../../lib/config/placements.ts'
import { GLOSSARY_TERM } from '../../lib/glossary/entries.ts'
import { Layout }        from '../../theme/components/layout/layout.ts'
import { useOctober }    from '../../theme/components/layout/season.ts'
import theme             from '../../theme/index.ts'
import { built }         from '../common/sandbox/built.ts'

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({ default: { Layout: { name: 'Layout' } } }))
vi.mock('../../theme/components/layout/season.ts', () => ({ useOctober: vi.fn<() => void>() }))
// VitePress resolves an address against the site's own base only inside a build.
const site = vi.hoisted(() => ({ provenance: undefined as unknown }))

// VitePress resolves an address against the site's own base, and hands a component where the build stands, only inside a build.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({ theme: { value: site } }),
  withBase : (path: string) => `/under${path}`
}))

/**
 * The figure the theme registers, drawn as the renderer draws the tag the rule
 * placing a drawing writes, under where the build stands.
 */
function registered(name: string, words?: () => VNode[]): HTMLElement {
  let held: Component | undefined
  theme.enhanceApp!({
    app: { component: (named: string, given: Component) => { if (named === FIGURE) held = given } }
  } as never)
  return mount({ render: () => h('div', [h(held!, { name }, words ? { default: words } : {})]) }).element as HTMLElement
}

site.provenance = built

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
  it('registers the word the glossary explains and the drawing a section carries', () => {
    const named: string[] = []
    theme.enhanceApp!({ app: { component: (name: string) => named.push(name) } } as never)
    expect(named).toStrictEqual([GLOSSARY_TERM, FIGURE, STAMP])
  })

  it('draws whichever figure the rule that placed it named, marked with its key, over its stamp', () => {
    const [figure, line] = registered('identity').children
    expect([figure!.getAttribute('class'), (figure as HTMLElement).dataset.visual, line!.className])
      .toStrictEqual(['tr tm-opening tm-identity', 'identity', 'tm-provenance-line'])
  })

  it('draws nothing for a name no drawing answers to, rather than an empty frame', () => {
    expect(registered('a drawing the theme has never had').childElementCount).toBe(0)
  })

  it('hands a drawing that wraps its section the section’s own words', () => {
    const words = [h('p', { class: 'tm-own' }, 'The section’s own words.')]
    expect(registered('inputs', () => words).querySelector('.tm-own')?.textContent).toBe('The section’s own words.')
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
