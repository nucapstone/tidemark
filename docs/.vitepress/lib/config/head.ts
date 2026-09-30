import type { HeadConfig } from 'vitepress'

import { preloaded } from '../shared/identity/faces.ts'
import { PALETTE }   from '../shared/palette.ts'

const PRELOADED = preloaded()

export function fontPreloads(assets: readonly string[]): HeadConfig[] {
  return assets.filter(asset => PRELOADED.test(asset)).map(href =>
    ['link', { as: 'font', crossorigin: '', href, rel: 'preload', type: 'font/woff2' }])
}

export function siteHead(base: string): HeadConfig[] {
  return [
    ['link', { href: `${base}favicon.svg`, rel: 'icon', type: 'image/svg+xml' }],
    ['meta', { content: PALETTE.toronto, name: 'theme-color' }]
  ]
}
