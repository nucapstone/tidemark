import type { Theme }      from 'vitepress'
import DefaultTheme        from 'vitepress/theme-without-fonts'
import { defineComponent } from 'vue'

import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-palette.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import 'virtual:tidemark-timing.css'
import './styles/tokens.css'
import './styles/page.css'
import './styles/depths.css'
import './styles/splash.css'
import './styles/openings.css'
import './styles/glossary.css'
import './styles/coast.css'
import './styles/graph.css'
import './styles/command-line.css'
import './styles/controls.css'
import './styles/palette.css'
import './styles/roles.css'
import './styles/series.css'
import './styles/faces.css'
import './styles/emblems.css'
import './styles/title.css'
import './styles/schedule.css'
import './styles/not-found.css'

import { FIGURE }       from '../lib/config/placements.ts'
import { GlossaryTerm } from './components/glossary-term.ts'
import { opening }      from './components/openings.ts'
import { Layout }       from './layout.ts'

const figure = defineComponent({
  props : { name: { required: true, type: String } },
  setup : (props, { slots }) => () => opening(props.name, { words: slots.default })
})

export default {
  Layout     : Layout,
  extends    : DefaultTheme,
  enhanceApp : ({ app }) => {
    app.component(GlossaryTerm.name!, GlossaryTerm)
    app.component(FIGURE, figure)
  }
} satisfies Theme
