// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import type { Router } from 'vitepress'
import DefaultTheme from 'vitepress/theme-without-fonts'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { type Component, h } from 'vue'

import { GLOSSARY_TERM } from '../../../docs/.vitepress/lib/glossary/entries.ts'
import { FIGURE, HOME, STAMP } from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { registerSheet } from '../../../docs/.vitepress/lib/shared/site/sheets.ts'
import { Layout } from '../../../docs/.vitepress/theme/components/layout/layout.tsx'
import { Figure } from '../../../docs/.vitepress/theme/components/provenance/stamp.tsx'
import theme from '../../../docs/.vitepress/theme/index.ts'
import { scoped } from '../common/harness/mounting.ts'

/**
 * The stand-ins for what the theme runs on every page, marking the page's root
 * through October and wiring its citations, so a test counts their calls.
 */
const hooks = vi.hoisted(() => ({ useCitations: vi.fn<() => void>(), useOctober: vi.fn<() => void>() }))

vi.mock('vitepress', async original => ({
  ...(await original<typeof import('vitepress')>()),
  withBase: (path: string) => `/under${path}`
}))

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({
  VPHomeContent: { name: 'VPHomeContent' },
  VPHomeHero: { name: 'VPHomeHero' },
  default: { Layout: { name: 'Layout' } }
}))
vi.mock('../../../docs/.vitepress/theme/components/layout/season.ts', () => ({ useOctober: hooks.useOctober }))
vi.mock('../../../docs/.vitepress/theme/components/citing/citations.ts', () => ({ useCitations: hooks.useCitations }))
// The front page reads the site's data, which only a running site hands it, so a stand-in names it.
vi.mock('../../../docs/.vitepress/theme/components/layout/home.tsx', () => ({
  Home: () => h('main', 'The front page')
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.doUnmock('vitepress/theme-without-fonts')
  vi.doUnmock('../../../docs/.vitepress/theme/components/layout/season.ts')
  vi.doUnmock('../../../docs/.vitepress/theme/components/citing/citations.ts')
  vi.doUnmock('../../../docs/.vitepress/theme/components/layout/home.tsx')
})

/**
 * Hands the theme `app` as VitePress does, in a scope stopped once the test
 * ends, so a listener the theme registers in one test never receives another
 * test's events.
 */
const enhance = (app: object, router: Partial<Router> = {}): void =>
  scoped(() => theme.enhanceApp!({ app, router } as never))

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
  it('retries a failed sheet on returning to the same cached page module', async () => {
    const head = document.createElement('head')
    vi.spyOn(document, 'head', 'get').mockReturnValue(head)
    const router: Partial<Router> = {}
    enhance({ component: () => null }, router)
    registerSheet('methods/fit.md', '/katex.css')
    const first = router.onAfterPageLoad!('/under/methods/fit')
    const failed = head.querySelector('link')!
    failed.dispatchEvent(new Event('error'))
    await first
    await router.onAfterPageLoad!('/under/plain')
    expect(head.querySelector('link')).toBeNull()

    const settled = vi.fn<() => void>()
    const retry = Promise.resolve(router.onAfterPageLoad!('/under/methods/fit?view=all#sum')).then(settled)
    const link = head.querySelector('link')!
    expect(link).not.toBe(failed)
    expect(link.getAttribute('href')).toBe('/under/katex.css')
    await flushPromises()
    expect(settled).not.toHaveBeenCalled()
    link.dispatchEvent(new Event('load'))
    await retry
    expect(settled).toHaveBeenCalledOnce()
  })

  it('wires every page’s citations to the reader’s moves, once', () => {
    hooks.useCitations.mockClear()
    enhance({ component: () => null })
    expect(hooks.useCitations).toHaveBeenCalledOnce()
  })

  it('registers the word the glossary explains, the drawing a section carries, its stamp, and the front page', () => {
    const named = new Map<string, Component>()
    enhance({ component: (name: string, given: Component) => named.set(name, given) })
    expect([[...named.keys()], named.get(FIGURE)]).toStrictEqual([[GLOSSARY_TERM, FIGURE, STAMP, HOME], Figure])
  })

  it('registers the front page as the site’s own once its import settles', async () => {
    const named = new Map<string, Component>()
    enhance({ component: (name: string, given: Component) => named.set(name, given) })
    const front = mount({ render: () => h(named.get(HOME)!) })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(front.text()).toBe('The front page')
  })
})
