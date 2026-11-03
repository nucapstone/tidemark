import './tailwind/site.css'

import type { Theme }      from 'vitepress'
import DefaultTheme        from 'vitepress/theme-without-fonts'
import { defineComponent } from 'vue'

import 'katex/dist/katex.min.css'
import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import './styles/layout/tokens.css'
import './styles/layout/page.css'
import './styles/layout/links.css'
import './styles/front/contours.css'
import './styles/front/hero.css'
import './styles/front/strip.css'
import './styles/front/cycle.css'
import './styles/front/first-soundings.css'
import './styles/front/inputs.css'
import './styles/front/team.css'
import './styles/openings/openings.css'
import './styles/network/ways.css'
import './styles/network/anchors.css'
import './styles/network/establish.css'
import './styles/glossary/term.css'
import './styles/gauges/coast-map.css'
import './styles/gauges/lanes.css'
import './styles/analysis/graph.css'
import './styles/analysis/promises.css'
import './styles/command/line.css'
import './styles/common/glyphs.css'
import './styles/layout/motion.css'
import './styles/heights/pass.css'
import './styles/pairing/pairing.css'
import './styles/residuals/residuals.css'
import './styles/identity/palette.css'
import './styles/identity/roles.css'
import './styles/identity/series.css'
import './styles/identity/emblems.css'
import './styles/identity/title.css'
import './styles/schedule/ring.css'
import './styles/schedule/calendar.css'
import './styles/catalog/catalog.css'
import './styles/tables/keyed.css'
import './styles/tables/tables.css'
import './styles/tables/flags.css'
import './styles/data/clone.css'
import './styles/install/terminal.css'
import './styles/orbit/not-found.css'

import { FIGURE }       from '../lib/config/placements.ts'
import { useCitations } from './components/citing/citations.ts'
import { GlossaryTerm } from './components/glossary/term.ts'
import { Home }         from './components/layout/home.ts'
import { Layout }       from './components/layout/layout.ts'
import { useOctober }   from './components/layout/season.ts'
import { opening }      from './components/openings/openings.ts'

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
