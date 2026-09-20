import path from 'node:path'

import { defineConfig } from 'vitepress'

import { withFrontPage }               from './lib/config/front-page.ts'
import { fontPreloads, siteHead }      from './lib/config/head.ts'
import { buildNav, buildSidebar }      from './lib/config/navigation.ts'
import { palettePlugin }               from './lib/config/palette-plugin.ts'
import { PAGES_DIR, SITE_TITLE }       from './lib/shared/constants.ts'
import { projectFacts }                from './lib/shared/manifest.ts'
import { cacheDir, docsDir, pagesDir } from './lib/shared/paths.ts'

const { description, homepage } = projectFacts(import.meta.url)

const base = new URL(homepage).pathname
const docs = docsDir(import.meta.url)

export default defineConfig({
  base        : base,
  cacheDir    : cacheDir(import.meta.url, 'vitepress'),
  cleanUrls   : true,
  description : description,
  head        : siteHead(base),
  srcDir      : PAGES_DIR,
  title       : SITE_TITLE,

  sitemap: { hostname: homepage },

  themeConfig: {
    nav       : buildNav(),
    outline   : { label: 'On This Page', level: [2, 3] },
    search    : { provider: 'local' },
    sidebar   : buildSidebar(pagesDir(import.meta.url)),
    siteTitle : false
  },

  vite: { plugins: [palettePlugin()], publicDir: path.join(docs, 'public') },

  transformHead({ assets }) {
    return fontPreloads(assets)
  },

  transformPageData(page) {
    return withFrontPage(page)
  }
})
