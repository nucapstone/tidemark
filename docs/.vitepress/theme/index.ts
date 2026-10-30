import './tailwind/site.css'

import type { Theme }      from 'vitepress'
import DefaultTheme        from 'vitepress/theme-without-fonts'
import { defineComponent } from 'vue'

import 'katex/dist/katex.min.css'
import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import './styles/doc/tokens.css'
import './styles/doc/prose.css'
import './styles/doc/sources.css'
import './styles/doc/links.css'
import './styles/front/first-soundings.css'
import './styles/gauges/coast-map.css'
import './styles/gauges/lanes.css'
import './styles/analysis/graph.css'
import './styles/command/line.css'
import './styles/common/glyphs.css'
import './styles/identity/palette.css'
import './styles/identity/roles.css'
import './styles/schedule/ring.css'
import './styles/schedule/calendar.css'
import './styles/catalog/catalog.css'
import './styles/data/clone.css'

import { FIGURE }       from '../lib/config/placements.ts'
import { useCitations } from './components/citing/citations.ts'
import { GlossaryTerm } from './components/glossary/term.tsx'
import { Home }         from './components/layout/home.tsx'
import { Layout }       from './components/layout/layout.tsx'
import { useOctober }   from './components/layout/season.ts'
import { opening }      from './components/openings/openings.tsx'

const figure = defineComponent({
  props : { name: { required: true, type: String }, of: { default: undefined, type: String } },
  setup : (props, { slots }) => () => opening(props.name, { of: props.of, words: slots.default })
})

export default {
  Layout     : Layout,
  extends    : DefaultTheme,
  enhanceApp : ({ app }) => {
    app.component(GlossaryTerm.name!, GlossaryTerm)
    app.component(FIGURE, figure)
    app.component(Home.name!, Home)
    useCitations()
  },

  setup: () => {
    useOctober()
  }
} satisfies Theme
