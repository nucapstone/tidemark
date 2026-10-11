import { useData }       from 'vitepress'
import DefaultTheme      from 'vitepress/theme-without-fonts'
import { type VNode, h } from 'vue'

import { CLOSING_KEY }  from '../lib/config/openings.ts'
import { Contours }     from './components/front/contours.ts'
import { Marquee }      from './components/front/strip/marquee.ts'
import { MotionSwitch } from './components/motion.ts'
import { NotFound }     from './components/orbit/not-found.ts'
import { opening }      from './components/openings.ts'
import { MARKS }        from './marks.ts'

const brand = (css: string, src: string) => (): VNode => h('img', { alt: 'tidemark', class: css, src })

const closes = () => {
  const { frontmatter, page } = useData()
  return opening(frontmatter.value[CLOSING_KEY], { at: page.value.relativePath })
}

/**
 * The default theme's layout with the site's own pieces in its slots, meaning
 * the marks, the switch that holds and plays the drawings at the bar's end, the
 * backdrop and the strip on the front page, the drawing a page closes on, and
 * the page a reader meets at an address the site carries no page for.
 */
export const Layout = (): VNode => h(DefaultTheme.Layout, null, {
  'doc-after'             : closes,
  'home-hero-after'       : () => h('div', { class: 'tm-opening-strip' }, [opening('two-ways'), h(Marquee)]),
  'home-hero-before'      : () => h(Contours),
  'home-hero-info-before' : brand('tm-wordmark', MARKS.wordmark),
  'nav-bar-content-after' : () => h(MotionSwitch),
  'nav-bar-title-before'  : brand('logo', MARKS.monogram),
  'not-found'             : () => h(NotFound)
})
