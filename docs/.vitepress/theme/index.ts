import './tailwind/site.css'

import type { Theme } from 'vitepress'
import DefaultTheme   from 'vitepress/theme-without-fonts'

import 'katex/dist/katex.min.css'
import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import './styles/doc/tokens.css'
import './styles/doc/prose.css'
import './styles/doc/sources.css'
import './styles/doc/links.css'

import { FIGURE, STAMP } from '../lib/config/placements.ts'
import { useCitations }  from './components/citing/citations.ts'
import { GlossaryTerm }  from './components/glossary/term.tsx'
import { Home }          from './components/layout/home.tsx'
import { Layout }        from './components/layout/layout.tsx'
import { useOctober }    from './components/layout/season.ts'
import * as stamp        from './components/provenance/stamp.tsx'

export default {
  Layout     : Layout,
  extends    : DefaultTheme,
  enhanceApp : ({ app }) => {
    app.component(GlossaryTerm.name!, GlossaryTerm)
    app.component(FIGURE, stamp.Figure)
    app.component(STAMP, stamp.StampLine)
    app.component(Home.name!, Home)
    useCitations()
  },

  setup: () => {
    useOctober()
  }
} satisfies Theme
