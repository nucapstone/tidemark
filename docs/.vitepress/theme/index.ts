import type { Theme }      from 'vitepress'
import DefaultTheme        from 'vitepress/theme-without-fonts'
import { defineComponent } from 'vue'

import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/literata/opsz-italic.css'
import '@fontsource-variable/literata/opsz.css'
import '@fontsource/young-serif'

import 'virtual:tidemark-palette.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import './styles/tokens.css'
import './styles/page.css'
import './styles/depths.css'
import './styles/splash.css'
import './styles/openings.css'
import './styles/glossary.css'
import './styles/coast.css'
import './styles/graph.css'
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
