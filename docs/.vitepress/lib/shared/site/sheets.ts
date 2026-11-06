import { withBase } from 'vitepress'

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
  const found   = document.head.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${address}"]`)
  if (found?.sheet) return
  const link = found ?? Object.assign(document.createElement('link'), { href: address, rel: 'stylesheet' })
  const read = new Promise(settle => {
    link.addEventListener('load', settle, { once: true })
    link.addEventListener('error', settle, { once: true })
  })
  if (!found) document.head.append(link)
  await read
}
