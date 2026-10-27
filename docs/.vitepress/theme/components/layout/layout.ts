import { useData }       from 'vitepress'
import DefaultTheme      from 'vitepress/theme-without-fonts'
import { type VNode, h } from 'vue'

import { CLOSING_KEY, HERO } from '../../../lib/shared/site/content-schemas.ts'
import { Contours }          from '../front/contours/contours.ts'
import { Marquee }           from '../front/strip/marquee.ts'
import { MotionSwitch }      from './motion.ts'
import { NotFound }          from '../orbit/not-found.ts'
import { Figure }            from '../provenance/stamp.ts'
import { MARKS, Wordmark }   from './marks.ts'

const closes = () => {
  const { frontmatter, page } = useData()
  const closing               = frontmatter.value[CLOSING_KEY] as unknown
  return typeof closing === 'string' ? h(Figure, { at: page.value.relativePath, name: closing }) : null
}

/**
 * The default theme's layout with the site's own pieces in its slots, meaning
 * the marks, the switch that holds and plays the drawings at the bar's end, the
 * backdrop and the strip on the front page, the drawing a page closes on, and
 * the page a reader meets at an address the site carries no page for.
 */
export const Layout = (): VNode => h(DefaultTheme.Layout, null, {
  'doc-after'             : closes,
  'home-hero-after'       : () => h('div', { class: 'tm-opening-strip' }, [h(Figure, { name: HERO }), h(Marquee)]),
  'home-hero-before'      : () => h(Contours),
  'home-hero-info-before' : () => h(Wordmark),
  'nav-bar-content-after' : () => h(MotionSwitch),
  'nav-bar-title-before'  : () => h('img', { alt: 'tidemark', class: 'logo', src: MARKS.monogram }),
  'not-found'             : () => h(NotFound)
})
