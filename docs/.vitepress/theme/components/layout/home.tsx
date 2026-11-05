import { Content }                     from 'vitepress'
import { VPHomeContent, VPHomeHero }   from 'vitepress/theme-without-fonts'
import { tv }                          from 'tailwind-variants/lite'
import { type VNode, defineComponent } from 'vue'

import { HOME }     from '../../../lib/shared/site/constants.ts'
import { HERO }     from '../../../lib/shared/site/content-schemas.ts'
import { Contours } from '../front/contours/contours.tsx'
import { Marquee }  from '../front/strip/marquee.tsx'
import { Figure }   from '../provenance/stamp.tsx'
import { Wordmark } from '../../shared/marks.tsx'

/**
 * The front page's box, which stands above the water and clips what spills
 * past its sides, as the default theme's own home page does, and ends as far
 * past its last words as the water rises, so a reader who reaches the foot has
 * scrolled every line clear of it.
 */
const PAGE = tv({ base: 'VPHome relative z-1 mb-depths-rise overflow-x-clip' })()
/**
 * The parts beneath the hero, the question and the strip standing over the
 * water, the question in one column, which takes the default theme's wider
 * home gutter once the window has room for it, on the page's own ground across
 * the whole window, so the water stays out from beneath its words and eases
 * back to its full strength below their last line.
 */
const STRIP = tv({
  slots: {
    asked : 'mx-auto box-border w-full max-w-912 px-24 40:px-48',
    base  : 'relative z-1 flex w-full flex-col gap-40'
  }
})()
/**
 * The page's ground the question lays across the whole window, easing out
 * below its words.
 */
const GROUND = {
  borderImageOutset : '0 var(--tm-window) var(--tm-space-24)',
  borderImageSlice  : '0 fill',
  borderImageSource : 'linear-gradient(var(--vp-c-bg) calc(100% - var(--tm-space-24)), transparent)'
}

/**
 * The front page, laid out as the default theme lays its home page but inside
 * one `main` element, so every part of it sits in the page's main landmark:
 * the water behind the hero, the wordmark as the hero's heading, the question
 * and the strip beneath the hero, and the page's own words. The theme
 * registers it under the name of the home layout, which the default theme
 * then renders in place of its own home page.
 */
export const Home = defineComponent({
  name: HOME,

  setup() {
    return (): VNode => (
      <main class={PAGE}>
        <Contours />
        <VPHomeHero>{{ 'home-hero-info-before': () => <h1><Wordmark /></h1> }}</VPHomeHero>
        <div class={STRIP.base()}>
          <Figure class={STRIP.asked()} name={HERO} style={GROUND} />
          <Marquee />
        </div>
        <VPHomeContent>{{ default: () => <Content /> }}</VPHomeContent>
      </main>
    )
  }
})
