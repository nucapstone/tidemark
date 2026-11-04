// @vitest-environment happy-dom
import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type VNode, h }            from 'vue'

import { FIGURE }            from '../../lib/config/placements.ts'
import { GLOSSARY_TERM }     from '../../lib/glossary/entries.ts'
import { HOME }              from '../../lib/shared/site/constants.ts'
import { Layout }            from '../../theme/components/layout/layout.tsx'
import { identity }          from '../../theme/components/network/ways.tsx'
import theme                 from '../../theme/index.ts'
import { reloading, scoped } from '../common/harness/mounting.ts'

/**
 * The stand-ins for what the theme runs on every page, marking the page's root
 * through October and wiring its citations, so a test counts their calls.
 */
const hooks = vi.hoisted(() => ({ useCitations: vi.fn<() => void>(), useOctober: vi.fn<() => void>() }))

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({
  VPHomeContent : { name: 'VPHomeContent' },
  VPHomeHero    : { name: 'VPHomeHero' },
  default       : { Layout: { name: 'Layout' } }
}))
vi.mock('../../theme/components/layout/season.ts', () => ({ useOctober: hooks.useOctober }))
vi.mock('../../theme/components/citing/citations.ts', () => ({ useCitations: hooks.useCitations }))
// VitePress resolves an address against the site's own base only inside a build.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

reloading()

type Setup = (props: { name: string }, context: { slots: { default?: () => VNode[] } }) => () => VNode | null

/**
 * Hands the theme `app` as VitePress does, in a scope stopped once the test
 * ends, so a listener the theme registers in one test never receives another
 * test's events.
 */
const enhance = (app: object): void => scoped(() => theme.enhanceApp!({ app } as never))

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
    expect(hooks.useOctober).toHaveBeenCalledOnce()
  })
})

describe('what the theme hands the renderer', () => {
  it('wires every page’s citations to the reader’s moves, once', () => {
    enhance({ component: () => null })
    expect(hooks.useCitations).toHaveBeenCalledOnce()
  })

  it('registers the word the glossary explains, the drawing a section carries, and the front page', () => {
    const named: string[] = []
    enhance({ component: (name: string) => named.push(name) })
    expect(named).toStrictEqual([GLOSSARY_TERM, FIGURE, HOME])
  })

  it('draws whichever figure the rule that placed it named', () => {
    const figure = registered('identity')
    expect(figure?.props?.class).toBe(identity().props?.class)
  })

  it('draws nothing for a name no drawing answers to, rather than an empty frame', () => {
    expect(registered('a drawing the theme has never had')).toBeNull()
  })

  it('hands a drawing that wraps its section the section’s own words', () => {
    const words = [h('p', {}, 'The section’s own words.')]
    const cards = registered('inputs', () => words)
    expect((cards!.children as VNode[]).flat().at(-1)).toBe(words[0])
  })
})
