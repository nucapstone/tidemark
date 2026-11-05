// @vitest-environment happy-dom
import { flushPromises, mount }     from '@vue/test-utils'
import DefaultTheme                 from 'vitepress/theme-without-fonts'
import { describe, expect, it, vi } from 'vitest'
import { type Component, h }        from 'vue'

import { GLOSSARY_TERM }       from '../../lib/glossary/entries.ts'
import { FIGURE, HOME, STAMP } from '../../lib/shared/site/constants.ts'
import { Layout }              from '../../theme/components/layout/layout.tsx'
import { Figure }              from '../../theme/components/provenance/stamp.tsx'
import theme                   from '../../theme/index.ts'
import { scoped }              from '../common/harness/mounting.ts'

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
// The front page reads the site's data, which only a running site hands it, so a stand-in names it.
vi.mock('../../theme/components/layout/home.tsx', () => ({ Home: () => h('main', 'The front page') }))

/**
 * Hands the theme `app` as VitePress does, in a scope stopped once the test
 * ends, so a listener the theme registers in one test never receives another
 * test's events.
 */
const enhance = (app: object): void => scoped(() => theme.enhanceApp!({ app } as never))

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

  it('registers the word the glossary explains, the drawing a section carries, its stamp, and the front page', () => {
    const named = new Map<string, Component>()
    enhance({ component: (name: string, given: Component) => named.set(name, given) })
    expect([[...named.keys()], named.get(FIGURE)]).toStrictEqual([[GLOSSARY_TERM, FIGURE, STAMP, HOME], Figure])
  })

  it('loads the front page as a chunk of its own, apart from what every page loads', async () => {
    const named = new Map<string, Component>()
    enhance({ component: (name: string, given: Component) => named.set(name, given) })
    const front = mount({ render: () => h(named.get(HOME)!) })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(front.text()).toBe('The front page')
  })
})
