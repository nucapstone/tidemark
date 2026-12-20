// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { createRouter } from 'vitepress/dist/client/app/router.js'
import { notFoundPageData } from 'vitepress/dist/client/shared.js'
import { afterAll, expect, it, vi } from 'vitest'

import { registerSheet } from '../../../docs/.vitepress/lib/shared/site/sheets.ts'
import theme from '../../../docs/.vitepress/theme/index.ts'

vi.mock('vitepress', async original => ({
  ...(await original<typeof import('vitepress')>()),
  withBase: (path: string) => `/under${path}`
}))
vi.mock('vitepress/dist/client/app/data.js', () => ({
  siteDataRef: { value: { base: '/under/', cleanUrls: true } }
}))

vi.mock('vitepress/theme-without-fonts', () => ({ default: {} }))
vi.mock('../../../docs/.vitepress/theme/components/citing/citations.ts', () => ({ useCitations: vi.fn<() => void>() }))

afterAll(() => {
  vi.doUnmock('vitepress')
  vi.doUnmock('vitepress/dist/client/app/data.js')
  vi.doUnmock('vitepress/theme-without-fonts')
  vi.doUnmock('../../../docs/.vitepress/theme/components/citing/citations.ts')
})

const network = '/under/methods/network'
const kit = '/under/identity/kit'

let pendingKit: Promise<void> | undefined
let sheet: Promise<void> | undefined
const router = createRouter(async path => {
  if (path === `${kit}/`) await pendingKit
  const relativePath = `${path.slice('/under/'.length).replace(/\/$/u, '')}.md`
  if (path === network) {
    // Only the first import evaluates the page's stylesheet registration.
    sheet ??= registerSheet(relativePath, '/katex.css')
    await sheet
  }
  return { __pageData: { ...notFoundPageData, relativePath }, default: { name: relativePath } }
})

theme.enhanceApp({ app: { component: () => null }, router } as never)

/**
 * Leave the network page cached with its stylesheet missing.
 */
async function failedVisit() {
  const head = document.createElement('head')
  vi.spyOn(document, 'head', 'get').mockReturnValue(head)
  await router.go('/under/plain')
  const first = router.go(network)
  await flushPromises()
  const failed = head.querySelector('link')!
  failed.dispatchEvent(new Event('error'))
  await first
  expect(router.route.path).toBe(network)
  expect(head.querySelector('link')).toBeNull()
  await router.go('/under/plain')
}

/**
 * Enter the page hook from a history entry with a saved scroll position.
 */
function traverse(to: string) {
  history.pushState({ scrollPosition: 42 }, '', to)
  window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
}

const visits = [
  { go: (to: string) => router.go(to), state: {}, via: 'link' },
  { go: traverse, state: { scrollPosition: 42 }, via: 'history' }
]

it.each(visits)('keeps the newer page when a $via stylesheet retry finishes late', async ({ go }) => {
  await failedVisit()
  const retry = go(`${network}?view=all#sum`)
  await flushPromises()
  const link = document.head.querySelector('link')!
  expect(link.getAttribute('href')).toBe('/under/katex.css')
  expect(router.route.path).toBe('/under/plain')
  await router.go(kit)
  expect(router.route.path).toBe(kit)
  link.dispatchEvent(new Event('load'))
  await retry
  await flushPromises()
  expect([location.pathname, router.route.path, router.route.data.relativePath]).toStrictEqual([
    kit,
    kit,
    'identity/kit.md'
  ])
})

it.each(visits)('keeps the newer $via URL when a delayed import removes its trailing slash', async ({ go, state }) => {
  await failedVisit()
  const imported = Promise.withResolvers<void>()
  pendingKit = imported.promise
  const older = router.go(`${kit}/`)
  await flushPromises()
  expect(location.pathname).toBe(`${kit}/`)
  const retry = go(`${network}?view=all#sum`)
  await flushPromises()
  expect(location.pathname).toBe(network)
  const link = document.head.querySelector('link')!
  expect(link.getAttribute('href')).toBe('/under/katex.css')
  imported.resolve()
  await older
  link.dispatchEvent(new Event('load'))
  await retry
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
