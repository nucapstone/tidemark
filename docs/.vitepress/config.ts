import { defineConfig } from 'vitepress'

import { fontPreloads, siteHead }    from './lib/config/head.ts'
import { buildNav, buildSidebar }    from './lib/config/navigation.ts'
import { pageData }                  from './lib/config/page-data.ts'
import { buildPlates, plateModules } from './lib/config/plates.ts'
import { stylesheets }               from './lib/config/stylesheets.ts'
import { markdownRules }             from './lib/markdown/rules.ts'
import { PAGES_DIR, SITE_TITLE }     from './lib/shared/site/constants.ts'
import { projectFacts }              from './lib/shared/site/manifest.ts'
import * as paths                    from './lib/shared/site/paths.ts'

const { base, description, homepage } = projectFacts(import.meta.url)
const pages                           = paths.pagesDir(import.meta.url)
const sidebar                         = await buildSidebar(pages)
const plates                          = await buildPlates(sidebar, pages)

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

  themeConfig: {
    nav       : buildNav(),
    outline   : { label: 'On This Page', level: [2, 3] },
    search    : { provider: 'local' },
    sidebar   : sidebar,
    siteTitle : false
  },

  vite: {
    plugins   : [stylesheets(), plateModules(plates)],
    publicDir : paths.publicDir(import.meta.url)
  }
})
