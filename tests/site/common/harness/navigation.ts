import { createRouter } from 'vitepress/dist/client/app/router.js'
import { notFoundPageData } from 'vitepress/dist/client/shared.js'

import { registerSheet } from '../../../../docs/.vitepress/lib/shared/site/sheets.ts'

/**
 * Simulate a cached page with a stylesheet and a second page whose import
 * the test can delay until another navigation starts.
 */
export function pageRouter(kit: string, network: string) {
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

  function delayKit() {
    const imported = Promise.withResolvers<void>()
    pendingKit = imported.promise
    return imported
  }

  return { delayKit, router }
}
