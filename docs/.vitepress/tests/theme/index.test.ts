// @vitest-environment happy-dom
import DefaultTheme                                         from 'vitepress/theme-without-fonts'
import { afterEach, beforeEach, describe, expect, it, vi }  from 'vitest'
import { type EffectScope, type VNode, effectScope, h }      from 'vue'

import { FIGURE }        from '../../lib/config/placements.ts'
import { GLOSSARY_TERM } from '../../lib/glossary/entries.ts'
import { Layout }        from '../../theme/components/layout/layout.ts'
import { useCitations }  from '../../theme/components/citing/citations.ts'
import { useOctober }    from '../../theme/components/layout/season.ts'
import theme             from '../../theme/index.ts'

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({ default: { Layout: { name: 'Layout' } } }))
vi.mock('../../theme/components/layout/season.ts', () => ({ useOctober: vi.fn<() => void>() }))
vi.mock('../../theme/components/citing/citations.ts', () => ({ useCitations: vi.fn<() => void>() }))
// VitePress resolves an address against the site's own base only inside a build.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

type Setup = (props: { name: string }, context: { slots: { default?: () => VNode[] } }) => () => VNode | null

/**
 * The scope each test hands the theme its app in, stopped once the test ends,
 * so a listener the theme registers in one test never receives another test's
 * events.
 */
let scope: EffectScope

beforeEach(() => { scope = effectScope() })
afterEach(() => { scope.stop() })

/**
 * Hands the theme `app` as VitePress does, inside the test's scope.
 */
const enhance = (app: object): void => scope.run(() => theme.enhanceApp!({ app } as never))

function registered(name: string, words?: () => VNode[]): VNode | null {
  let held: { setup: Setup } | undefined
  enhance({ component: (named: string, given: never) => { if (named === FIGURE) held = given } })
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
  it('wires every page’s citations to the reader’s moves, once', () => {
    enhance({ component: () => null })
    expect(useCitations).toHaveBeenCalledOnce()
  })

  it('registers the word the glossary explains and the drawing a section carries', () => {
    const named: string[] = []
    enhance({ component: (name: string) => named.push(name) })
    expect(named).toStrictEqual([GLOSSARY_TERM, FIGURE])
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
