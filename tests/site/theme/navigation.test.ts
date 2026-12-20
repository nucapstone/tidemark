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

/**
 * Only the first import of the network page evaluates its stylesheet registration.
 */
function siteRouter() {
  let sheet: Promise<void> | undefined
  return createRouter(async path => {
    const relativePath = `${path.slice('/under/'.length)}.md`
    if (path === network) {
      sheet ??= registerSheet(relativePath, '/katex.css')
      await sheet
    }
    return { __pageData: { ...notFoundPageData, relativePath }, default: { name: relativePath } }
  })
}

it('keeps the newer page when a cached page’s stylesheet retry finishes late', async () => {
  const head = document.createElement('head')
  vi.spyOn(document, 'head', 'get').mockReturnValue(head)
  const router = siteRouter()
  theme.enhanceApp({ app: { component: () => null }, router } as never)
  const first = router.go(network)
  await flushPromises()
  const failed = head.querySelector('link')!
  failed.dispatchEvent(new Event('error'))
  await first
  expect(router.route.path).toBe(network)
  await router.go('/under/plain')
  expect(head.querySelector('link')).toBeNull()

  const retry = router.go(`${network}?view=all#sum`)
  await flushPromises()
  const link = head.querySelector('link')!
  expect(link).not.toBe(failed)
  expect(link.getAttribute('href')).toBe('/under/katex.css')
  expect(router.route.path).toBe('/under/plain')
  await router.go(kit)
  expect(router.route.path).toBe(kit)
  link.dispatchEvent(new Event('load'))
  await retry
  expect([location.pathname, router.route.path, router.route.data.relativePath]).toStrictEqual([
    kit,
    kit,
    'identity/kit.md'
  ])
})
