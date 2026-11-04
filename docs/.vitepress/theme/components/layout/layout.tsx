import { useData }                          from 'vitepress'
import DefaultTheme                         from 'vitepress/theme-without-fonts'
import { type VNode, defineAsyncComponent } from 'vue'

import { CLOSING_KEY } from '../../../lib/config/openings.ts'
import { NotFound }    from '../orbit/not-found.tsx'
import { opening }     from '../openings/openings.tsx'
import { MARKS }       from '../../shared/marks.tsx'

/**
 * The switch that holds and plays the drawings, loaded as a chunk of its own.
 * VitePress puts every module the theme imports statically into the chunk
 * each page loads, and the switch reaches the kit's controls entry, which
 * imports every control and its machine, so a static import would set them all
 * on every page, whereas this chunk holds the switch's machine alone.
 */
const MotionSwitch = defineAsyncComponent(async () => (await import('./motion.tsx')).MotionSwitch)

const closes = () => {
  const { frontmatter, page } = useData()
  return opening(frontmatter.value[CLOSING_KEY], { at: page.value.relativePath })
}

/**
 * The default theme's layout with the site's own pieces in its slots, meaning
 * the marks, the switch that holds and plays the drawings at the bar's end, the
 * drawing a page closes on, and the page a reader meets at an address the site
 * carries no page for. The front page is the site's own `Home`, which the
 * theme registers under the home layout's name.
 */
export const Layout = (): VNode => (
  <DefaultTheme.Layout>
    {{
      'doc-after'             : closes,
      'nav-bar-content-after' : () => <MotionSwitch />,
      'nav-bar-title-before'  : () => <img alt='tidemark' class='logo' src={MARKS.monogram} />,
      'not-found'             : () => <NotFound />
    }}
  </DefaultTheme.Layout>
)
