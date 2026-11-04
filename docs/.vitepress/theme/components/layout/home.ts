import { Content }                        from 'vitepress'
import { VPHomeContent, VPHomeHero }      from 'vitepress/theme-without-fonts'
import { type VNode, defineComponent, h } from 'vue'

import { HOME }     from '../../../lib/shared/site/constants.ts'
import { HERO }     from '../../../lib/shared/site/content-schemas.ts'
import { Contours } from '../front/contours/contours.ts'
import { Marquee }  from '../front/strip/marquee.ts'
import { Figure }   from '../provenance/stamp.ts'
import { Wordmark } from '../../shared/marks.ts'

/**
 * The front page, laid out as the default theme lays its home page but inside
 * one `main` element, so every part of it sits in the page's main landmark:
 * the water behind the hero, the wordmark as the hero's heading, the question
 * beside its stamp and the strip beneath the hero, and the page's own words. The theme
 * registers it under the name of the home layout, which the default theme
 * then renders in place of its own home page.
 */
export const Home = defineComponent({
  name: HOME,

  setup() {
    return (): VNode => h('main', { class: 'VPHome' }, [
      h(Contours),
      h(VPHomeHero, null, { 'home-hero-info-before': () => h('h1', {}, h(Wordmark)) }),
      h('div', { class: 'tm-opening-strip' }, [h(Figure, { name: HERO }), h(Marquee)]),
      h(VPHomeContent, null, { default: () => h(Content) })
    ])
  }
})
