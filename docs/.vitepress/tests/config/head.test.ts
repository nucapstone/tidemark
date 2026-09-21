import { describe, expect, it } from 'vitest'

import { fontPreloads, siteHead } from '../../lib/config/head.ts'
import { PALETTE }                from '../../lib/shared/palette.ts'

describe('siteHead', () => {
  it.each(['/', '/tidemark/'])('resolves the favicon beneath the base %s', base => {
    expect(siteHead(base)).toContainEqual(
      ['link', { href: `${base}favicon.svg`, rel: 'icon', type: 'image/svg+xml' }]
    )
  })

  it('takes the theme color from the palette rather than restating the hex', () => {
    expect(siteHead('/')).toContainEqual(['meta', { content: PALETTE.toronto, name: 'theme-color' }])
  })
})

describe('fontPreloads', () => {
  it('preloads the latin body and display faces and no other asset', () => {
    const literata = '/tidemark/assets/literata-latin-opsz-normal.BHZsWIlc.woff2'
    const young    = '/tidemark/assets/young-serif-latin-400-normal.DIMmNPI9.woff2'
    expect(fontPreloads([
      '/tidemark/assets/literata-greek-opsz-normal.C0ffee12.woff2',
      '/tidemark/assets/literata-latin-opsz-italic.C0ffee34.woff2',
      '/tidemark/assets/style.bZekQRCD.css',
      literata,
      young
    ])).toStrictEqual([literata, young].map(href =>
      ['link', { as: 'font', crossorigin: '', href, rel: 'preload', type: 'font/woff2' }]))
  })
})
