import { defineConfig } from 'vitepress'

import * as head                            from './lib/config/head.ts'
import { buildNav, buildSidebar }           from './lib/config/navigation.ts'
import { pageData }                         from './lib/config/page-data.ts'
import { buildPlates }                      from './lib/config/plates.ts'
import { components, layered, stylesheets } from './lib/config/plugins.ts'
import { markdownRules }                    from './lib/markdown/rules.ts'
import { PAGES_DIR, SITE_TITLE }            from './lib/shared/site/constants.ts'
import { projectFacts }                     from './lib/shared/site/manifest.ts'
import * as paths                           from './lib/shared/site/paths.ts'

const { base, description, homepage } = projectFacts(import.meta.url)
const pages                           = paths.pagesDir(import.meta.url)
const sidebar                         = await buildSidebar(pages)
const plates                          = await buildPlates(sidebar, pages)
const previews                        = head.Previews.under(import.meta.url)

export default defineConfig({
  base              : base,
  buildEnd          : ({ outDir }) => previews.write(outDir),
  cacheDir          : paths.cacheDir(import.meta.url, 'vitepress'),
  cleanUrls         : true,
  description       : description,
  head              : head.siteHead(base),
  markdown          : { config: markdownRules },
  sitemap           : { hostname: homepage },
  srcDir            : PAGES_DIR,
  title             : SITE_TITLE,
  transformHead     : context => [...head.fontPreloads(context.assets), ...previews.head(context)],
  transformPageData : await pageData(import.meta.url, sidebar, plates),

  themeConfig: {
    nav       : buildNav(),
    outline   : { label: 'On This Page', level: [2, 3] },
    search    : { provider: 'local' },
    sidebar   : sidebar,
    siteTitle : false
  },

  vite: {
    plugins   : [...layered(), stylesheets(), components()],
    publicDir : paths.publicDir(import.meta.url)
  }
})
