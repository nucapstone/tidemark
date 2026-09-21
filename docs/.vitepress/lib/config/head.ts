import type { HeadConfig } from 'vitepress'

import { PALETTE } from '../shared/palette.ts'

// The two faces a page sets above the fold, as their latin files are named once hashed.
const PRELOADED = /(?:literata-latin-opsz-normal|young-serif-latin-400-normal)\.[\w-]+\.woff2$/u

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
