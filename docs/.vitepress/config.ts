import { defineConfig } from 'vitepress'

import * as head                  from './lib/config/head.ts'
import { buildNav, buildSidebar } from './lib/config/navigation.ts'
import {
  DEFERRED,
  KATEX,
  bundled,
  components,
  layered,
  recorded,
  stylesheets,
  talkDefines,
  talkHead
} from './lib/config/plugins.ts'
import { liftedData }                                       from './lib/config/sandbox.ts'
import { type Themed, provenance, replayable, stampedOnce } from './lib/config/visuals.ts'
import { SITE_MARKDOWN, SITE_SEARCH }                       from './lib/markdown/options.ts'
import { PAGES_DIR, SITE_TITLE }                            from './lib/shared/site/constants.ts'
import { projectFacts }                                     from './lib/shared/site/manifest.ts'
import * as paths                                           from './lib/shared/site/paths.ts'

const { base, description, homepage } = projectFacts(import.meta.url)
const pages                           = paths.pagesDir(import.meta.url)
const sidebar                         = await buildSidebar(pages)
const { built, weighed }              = await provenance(import.meta.url, sidebar)
const previews                        = head.Previews.under(import.meta.url, built, sidebar)
const { placed, served, transform }   = await liftedData(import.meta.url, pages, sidebar, built.visuals, previews)

export default defineConfig<Themed>({
  base              : base,
  buildEnd          : ({ outDir }) => previews.write(outDir),
  cacheDir          : paths.cacheDir(import.meta.url, 'vitepress'),
  cleanUrls         : true,
  description       : description,
  head              : head.siteHead(base),
  markdown          : SITE_MARKDOWN,
  sitemap           : { hostname: homepage },
  srcDir            : PAGES_DIR,
  title             : SITE_TITLE,
  transformHead     : context => [
    ...head.fontPreloads(context.assets),
    ...KATEX.head(context),
    ...talkHead(context),
    ...previews.head(context)
  ],
  transformHtml     : (code, id) => { stampedOnce(code, id) },
  transformPageData : transform,

  themeConfig: {
    nav        : buildNav(),
    outline    : { label: 'On This Page', level: [2, 3] },
    provenance : built,
    replayable : replayable(import.meta.url),
    search     : SITE_SEARCH,
    sidebar    : sidebar,
    siteTitle  : false
  },

  vite: {
    plugins   : [
      ...layered(), stylesheets(), components(), KATEX.plugin(), DEFERRED.plugin(), bundled(paths.docsDir(import.meta.url)),
      placed, weighed, served, recorded(import.meta.url)
    ],
    publicDir : paths.publicDir(import.meta.url),
    define    : talkDefines(import.meta.url)
  }
})
