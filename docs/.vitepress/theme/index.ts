import './tailwind/site.css'

import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme-without-fonts'
import { defineAsyncComponent } from 'vue'

import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import './styles/doc/tokens.css'
import './styles/doc/prose.css'
import './styles/doc/sources.css'
import './styles/doc/links.css'

import { FIGURE, HOME, STAMP } from '../lib/shared/site/constants.ts'
import { pageSheet } from '../lib/shared/site/sheets.ts'
import { useCitations } from './components/citing/citations.ts'
import { GlossaryTerm } from './components/glossary/term.tsx'
import { Layout } from './components/layout/layout.tsx'
import { useOctober } from './components/layout/season.ts'
import * as stamp from './components/provenance/stamp.tsx'

/**
 * The front page, loaded as a chunk of its own, since only the front page
 * draws it, so no other page loads its hero, its strip, or its water.
 */
const Home = defineAsyncComponent(async () => (await import('./components/layout/home.tsx')).Home)

export default {
  Layout: Layout,
  extends: DefaultTheme,
  enhanceApp: ({ app, router }) => {
    let navigation = 0
    router.onBeforePageLoad = async to => {
      const current = ++navigation
      const sheet = pageSheet(to)
      if (!sheet || typeof window === 'undefined') return true

      // VitePress changes history before this hook but records the pending
      // path afterward. An older import can still replace this entry with
      // its canonical URL while the stylesheet loads.
      const { href, pathname } = location
      const state: unknown = history.state
      await sheet
      if (current !== navigation) return false
      if (location.pathname !== pathname) history.replaceState(state, '', href)
      return true
    }
    app.component(GlossaryTerm.name!, GlossaryTerm)
    app.component(FIGURE, stamp.Figure)
    app.component(STAMP, stamp.StampLine)
    app.component(HOME, Home)
    useCitations()
  },

  setup: () => {
    useOctober()
  }
} satisfies Theme
