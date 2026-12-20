// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { type Component, h } from 'vue'

import { GLOSSARY_TERM } from '../../../docs/.vitepress/lib/glossary/entries.ts'
import { FIGURE, HOME, STAMP } from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { Layout } from '../../../docs/.vitepress/theme/components/layout/layout.tsx'
import { Figure } from '../../../docs/.vitepress/theme/components/provenance/stamp.tsx'
import theme from '../../../docs/.vitepress/theme/index.ts'
import { scoped } from '../common/harness/mounting.ts'
import { pageRouter } from '../common/harness/navigation.ts'

/**
 * The stand-ins for what the theme runs on every page, marking the page's root
 * through October and wiring its citations, so a test counts their calls.
 */
const hooks = vi.hoisted(() => ({
  defaultTheme: { Layout: { name: 'Layout' } },
  useCitations: vi.fn<() => void>(),
  useOctober: vi.fn<() => void>()
}))

vi.mock('vitepress', async original => ({
  ...(await original<typeof import('vitepress')>()),
  withBase: (path: string) => `/under${path}`
}))
vi.mock('vitepress/dist/client/app/data.js', () => ({
  siteDataRef: { value: { base: '/under/', cleanUrls: true } }
}))
// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({
  VPHomeContent: { name: 'VPHomeContent' },
  VPHomeHero: { name: 'VPHomeHero' },
  default: hooks.defaultTheme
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
  vi.doUnmock('vitepress/dist/client/app/data.js')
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
const enhance = (app: object, router: object = {}): void => scoped(() => theme.enhanceApp({ app, router } as never))

describe('the theme', () => {
  it('extends the default theme with the site’s own layout, rather than replacing it', () => {
    expect(theme.extends).toBe(hooks.defaultTheme)
    expect(theme.Layout).toBe(Layout)
  })

  it('marks the page’s root through October from its own setup, once for every page', () => {
    theme.setup!()
    expect(hooks.useOctober).toHaveBeenCalledOnce()
  })
})

describe('what the theme hands the renderer', () => {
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

const network = '/under/methods/network'
const destination = `${network}?view=all#sum`
const kit = '/under/identity/kit'

const { delayKit, router } = pageRouter(kit, network)

/**
 * Leave the network page cached with its stylesheet missing.
 */
async function failedVisit() {
  enhance({ component: () => null }, router)
  const head = document.createElement('head')
  vi.spyOn(document, 'head', 'get').mockReturnValue(head)
  await router.go('/under/plain')
  const first = router.go(destination)
  await flushPromises()
  const failed = head.querySelector('link')!
  failed.dispatchEvent(new Event('error'))
  await first
  expect(router.route.path).toBe(network)
  expect(head.querySelector('link')).toBeNull()
}

/**
 * Start a page import that will remove the trailing slash if it commits.
 */
async function delayedKit() {
  const imported = delayKit()
  const older = router.go(`${kit}/`)
  await flushPromises()
  expect(location.pathname).toBe(`${kit}/`)
  return { imported, older }
}

/**
 * Enter the page hook from a history entry with a saved scroll position.
 */
function traverse(to: string) {
  history.pushState({ scrollPosition: 42 }, '', to)
  window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
}

function loadSheet(link: HTMLLinkElement): void {
  link.dispatchEvent(new Event('load'))
}

const visits = [
  { go: (to: string) => router.go(to), state: {}, via: 'link' },
  { go: traverse, state: { scrollPosition: 42 }, via: 'history' }
]

it.each(visits)('keeps the newer page when a $via stylesheet retry finishes late', async ({ go }) => {
  await failedVisit()
  await router.go('/under/plain')
  const retry = go(destination)
  await flushPromises()
  const link = document.head.querySelector('link')!
  expect(link.getAttribute('href')).toBe('/under/katex.css')
  expect(router.route.path).toBe(network)
  await router.go(kit)
  expect(router.route.path).toBe(kit)
  loadSheet(link)
  await retry
  await flushPromises()
  expect([location.pathname, router.route.path, router.route.data.relativePath]).toStrictEqual([
    kit,
    kit,
    'identity/kit.md'
  ])
})

const completions = visits.flatMap(visit => [
  {
    ...visit,
    load: (link: HTMLLinkElement, older: Promise<void>) => older.then(() => loadSheet(link)),
    timing: 'before the stylesheet'
  },
  { ...visit, load: loadSheet, timing: 'alongside the stylesheet' }
])

it.each(completions)('keeps the $via URL when the older import finishes $timing', async ({ go, load, state }) => {
  await failedVisit()
  await router.go('/under/plain')
  const { imported, older } = await delayedKit()
  const retry = go(destination)
  await flushPromises()
  expect(location.pathname).toBe(network)
  const link = document.head.querySelector('link')!
  expect(link.getAttribute('href')).toBe('/under/katex.css')
  imported.resolve()
  await Promise.all([load(link, older), older, retry])
  await flushPromises()
  expect(history.state).toStrictEqual(state)
  expect([location.pathname, location.search, location.hash]).toStrictEqual([network, '?view=all', '#sum'])
  expect([router.route.path, router.route.query, router.route.hash, router.route.data.relativePath]).toStrictEqual([
    network,
    '?view=all',
    '#sum',
    'methods/network.md'
  ])
})

it('returns to the network page after a link interrupts a stylesheet retry on Back', async () => {
  await failedVisit()
  const { imported, older } = await delayedKit()
  history.back()
  await flushPromises()
  expect(location.pathname).toBe(network)
  const link = document.head.querySelector('link')!
  expect(link.getAttribute('href')).toBe('/under/katex.css')
  imported.resolve()
  await older
  await router.go('/under/plain')
  loadSheet(link)
  await flushPromises()
  expect(router.route.path).toBe('/under/plain')
  history.back()
  await flushPromises()
  expect([location.pathname, location.search, location.hash]).toStrictEqual([network, '?view=all', '#sum'])
  expect(router.route.data.relativePath).toBe('methods/network.md')
})
