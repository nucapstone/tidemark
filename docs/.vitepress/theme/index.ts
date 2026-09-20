import { type Theme, useData } from 'vitepress'
import DefaultTheme            from 'vitepress/theme-without-fonts'
import { defineComponent, h }   from 'vue'

import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/literata/opsz-italic.css'
import '@fontsource-variable/literata/opsz.css'
import '@fontsource/young-serif'

import 'virtual:tidemark-palette.css'
import 'virtual:tidemark-recorder.css'
import './styles/tokens.css'
import './styles/base.css'

import { CLOSING_KEY } from '../lib/config/openings.ts'
import { FIGURE }                   from '../lib/config/placements.ts'
import { GlossaryTerm } from './components/glossary-term.ts'
import { Contours }     from './components/contours.ts'
import { marquee }      from './components/marquee.ts'
import { opening }      from './components/openings.ts'

import { MARKS } from './marks.ts'

/** The drawing a page closes on, which most pages leave unset. */
const closes = () => {
  const { frontmatter, page } = useData()
  return opening(frontmatter.value[CLOSING_KEY], page.value.relativePath)
}

/** A drawing a page carries inside one of its sections, named by the rule that placed it. */
const figure = defineComponent({
  props : { name: { required: true, type: String } },
  setup : props => () => opening(props.name)
})

export default {
  enhanceApp: ({ app }) => {
    app.component('GlossaryTerm', GlossaryTerm)
    app.component(FIGURE, figure)
  },
  extends : DefaultTheme,
  Layout  : () => h(DefaultTheme.Layout, null, {
    'doc-after'             : closes,
    'home-hero-after'       : () => h('div', { class: 'tm-opening-strip' }, [opening('two-ways'), marquee()]),
    'home-hero-before'      : () => h(Contours),
    'home-hero-info-before' : () => h('img', { alt: 'tidemark', class: 'tm-wordmark', src: MARKS.wordmark }),
    'nav-bar-title-before'  : () => h('img', { alt: 'tidemark', class: 'logo', src: MARKS.monogram })
  })
} satisfies Theme
