import path from 'node:path'

import { defineConfig } from 'vitepress'

import { fontPreloads, siteHead } from './lib/config/head.ts'
import { buildNav, buildSidebar } from './lib/config/navigation.ts'
import { pageData }               from './lib/config/page-data.ts'
import { stylesheets }            from './lib/config/stylesheets.ts'
import { markdownRules }          from './lib/markdown/rules.ts'
import { PAGES_DIR, SITE_TITLE }  from './lib/shared/site/constants.ts'
import { projectFacts }           from './lib/shared/site/manifest.ts'
import * as paths                 from './lib/shared/site/paths.ts'

const { base, description, homepage } = projectFacts(import.meta.url)
const docs                            = paths.docsDir(import.meta.url)
const sidebar                         = await buildSidebar(paths.pagesDir(import.meta.url))

export default defineConfig({
  base              : base,
  cacheDir          : paths.cacheDir(import.meta.url, 'vitepress'),
  cleanUrls         : true,
  description       : description,
  head              : siteHead(base),
  markdown          : { config: markdownRules },
  sitemap           : { hostname: homepage },
  srcDir            : PAGES_DIR,
  title             : SITE_TITLE,
  transformHead     : ({ assets }) => fontPreloads(assets),
  transformPageData : await pageData(import.meta.url),
  vite              : { plugins: [stylesheets()], publicDir: path.join(docs, 'public') },
  themeConfig       : {
    nav       : buildNav(),
    outline   : { label: 'On This Page', level: [2, 3] },
    search    : { provider: 'local' },
    sidebar   : sidebar,
    siteTitle : false
  }
})
