import path from 'node:path'

import { defineConfig } from 'vitepress'

import { withPageData }                from './lib/config/page-data.ts'
import { fontPreloads, siteHead }      from './lib/config/head.ts'
import { buildNav, buildSidebar }      from './lib/config/navigation.ts'
import { stylesheets }                 from './lib/config/stylesheets.ts'
import { markdownRules }               from './lib/markdown/rules.ts'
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

  markdown: { config: markdownRules },

  sitemap: { hostname: homepage },

  themeConfig: {
    nav       : buildNav(),
    outline   : { label: 'On This Page', level: [2, 3] },
    search    : { provider: 'local' },
    sidebar   : buildSidebar(pagesDir(import.meta.url)),
    siteTitle : false
  },

  vite: { plugins: [stylesheets()], publicDir: path.join(docs, 'public') },

  transformHead({ assets }) {
    return fontPreloads(assets)
  },

  transformPageData(page) {
    return withPageData(page)
  }
})
