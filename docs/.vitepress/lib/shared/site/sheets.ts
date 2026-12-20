import { withBase } from 'vitepress'

const loading = new WeakMap<HTMLLinkElement, Promise<void>>()
const sheets = new Map<string, string>()

/**
 * Page modules run once. Record the sheet when the module loads so the router
 * can await it on every visit, including a return after a failed request.
 */
export function registerSheet(page: string, href: string): void {
  sheets.set(withBase(`/${page.replace(/\.md$/u, '')}`), href)
}

/**
 * VitePress calls this after loading the destination module and before paint.
 */
export function pageSheet(to: string): Promise<void> | undefined {
  const path = new URL(to, 'https://localhost').pathname.replace(/\.html$/u, '').replace(/\/$/u, '/index')
  const href = sheets.get(path)
  return href === undefined ? undefined : linked(href)
}

/**
 * Links the sheet the site serves at `href` from the page's head, once, and
 * settles once the browser has read it or failed to, so a page awaiting it
 * paints nothing the sheet styles before the sheet applies. A sheet the
 * server's render already linked settles at once, and under that render, which
 * links the sheet itself, nothing is linked.
 *
 * Args:
 *   href: Where the sheet is served, from the site's base.
 */
export async function linked(href: string): Promise<void> {
  if (typeof document === 'undefined') return
  const address = withBase(href)
  const found = document.head.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${address}"]`)
  if (found?.sheet) return
  if (found) {
    const pending = loading.get(found)
    if (pending) return pending
    // A server-rendered link may have failed before navigation attached a listener.
    found.remove()
  }
  const link = Object.assign(document.createElement('link'), { href: address, rel: 'stylesheet' })
  const read = new Promise<void>(settle => {
    link.addEventListener('load', () => settle(), { once: true })
    link.addEventListener(
      'error',
      () => {
        link.remove()
        settle()
      },
      { once: true }
    )
  })
  loading.set(link, read)
  document.head.append(link)
  await read
}
