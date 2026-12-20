// @vitest-environment happy-dom
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { linked } from '../../../../docs/.vitepress/lib/shared/site/sheets.ts'

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
})

const HREF = '/assets/katex/katex.0a4c1606.css'

/**
 * The sheets the page's head links, by their addresses.
 */
const linking = (): string[] =>
  [...document.head.querySelectorAll('link[rel="stylesheet"]')].map(link => link.getAttribute('href')!)

/**
 * Settles `link` as the browser does once it has read the sheet.
 */
const read = (link = document.head.querySelector('link')!): void => {
  link.dispatchEvent(new Event('load'))
}

beforeEach(() => {
  // Keep links detached so the test controls when each load succeeds or fails.
  vi.spyOn(document, 'head', 'get').mockReturnValue(document.createElement('head'))
})

describe('linking a sheet from the page’s head', () => {
  it('links the sheet once and settles only once the browser has read it', async () => {
    const settled = vi.fn<() => void>()
    const pending = linked(HREF).then(settled)
    const again = linked(HREF)
    await Promise.resolve()
    expect([linking(), settled.mock.calls.length]).toStrictEqual([[`/under${HREF}`], 0])
    read()
    await Promise.all([pending, again])
    expect([linking(), settled.mock.calls.length]).toStrictEqual([[`/under${HREF}`], 1])
  })

  it('settles at once on a sheet the server’s render linked and the browser has read', async () => {
    const link = Object.assign(document.createElement('link'), { href: `/under${HREF}`, rel: 'stylesheet' })
    Object.defineProperty(link, 'sheet', { value: new CSSStyleSheet() })
    document.head.append(link)
    await expect(linked(HREF)).resolves.toBeUndefined()
    expect(linking()).toStrictEqual([`/under${HREF}`])
  })

  it('retries a server link that failed before navigation', async () => {
    const stale = Object.assign(document.createElement('link'), { href: `/under${HREF}`, rel: 'stylesheet' })
    document.head.append(stale)
    const next = linked(HREF)
    expect(stale.parentElement).toBeNull()
    read()
    await next
  })

  it('settles all callers on failure and retries on the next navigation', async () => {
    const pending = linked(HREF)
    const again = linked(HREF)
    const first = document.head.querySelector('link')!
    first.dispatchEvent(new Event('error'))
    await Promise.all([pending, again])
    expect(linking()).toStrictEqual([])
    const next = linked(HREF)
    expect(linking()).toStrictEqual([`/under${HREF}`])
    read()
    await next
  })
})
