import { type Theme, useData }            from 'vitepress'
import DefaultTheme                       from 'vitepress/theme-without-fonts'
import { type VNode, defineComponent, h } from 'vue'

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

import { CLOSING_KEY }  from '../lib/config/openings.ts'
import { FIGURE }       from '../lib/config/placements.ts'
import { Contours }     from './components/contours.ts'
import { GlossaryTerm } from './components/glossary-term.ts'
import { marquee }      from './components/marquee.ts'
import { opening }      from './components/openings.ts'
import { MARKS }        from './marks.ts'

const brand = (css: string, src: string) => (): VNode => h('img', { alt: 'tidemark', class: css, src })

const closes = () => {
  const { frontmatter, page } = useData()
  return opening(frontmatter.value[CLOSING_KEY], { at: page.value.relativePath })
}

const figure = defineComponent({
  props : { name: { required: true, type: String } },
  setup : (props, { slots }) => () => opening(props.name, { words: slots.default })
})

export default {
  extends: DefaultTheme,

  Layout: () => h(DefaultTheme.Layout, null, {
    'doc-after'             : closes,
    'home-hero-after'       : () => h('div', { class: 'tm-opening-strip' }, [opening('two-ways'), marquee()]),
    'home-hero-before'      : () => h(Contours),
    'home-hero-info-before' : brand('tm-wordmark', MARKS.wordmark),
    'nav-bar-title-before'  : brand('logo', MARKS.monogram)
  }),

  enhanceApp: ({ app }) => {
    app.component(GlossaryTerm.name!, GlossaryTerm)
    app.component(FIGURE, figure)
  }
} satisfies Theme
