import { useData } from 'vitepress'
import DefaultTheme from 'vitepress/theme-without-fonts'
import { Suspense, type VNode, defineAsyncComponent, nextTick } from 'vue'

import { READY, SPLASH } from '../../../lib/shared/site/constants.ts'
import { CLOSING_KEY } from '../../../lib/shared/site/content-schemas.ts'
import { Figure } from '../provenance/stamp.tsx'
import { MARKS } from '../../shared/marks.tsx'
import { useKeyed } from './keyed.ts'
import { useOctober } from './season.ts'

/**
 * The switch that holds and plays the drawings, loaded as a chunk of its own.
 * VitePress puts every module the theme imports statically into the chunk
 * each page loads, and the switch reaches the kit's controls entry, which
 * imports every control and its machine, so a static import would set them all
 * on every page, whereas this chunk holds the switch's machine alone.
 */
const MotionSwitch = defineAsyncComponent(async () => (await import('./motion.tsx')).MotionSwitch)
/**
 * The rule that brings a splash's sidebar over, loaded as a chunk of its own,
 * since only a page opening on a splash draws it.
 */
const SidebarRule = defineAsyncComponent(async () => (await import('./rule.tsx')).SidebarRule)
/**
 * The page a reader meets at an address the site carries no page for, loaded
 * as a chunk of its own, since no other page draws its orbit.
 */
const NotFound = defineAsyncComponent(async () => (await import('../orbit/not-found.tsx')).NotFound)

/**
 * The drawing a page's frontmatter closes it on, beside its stamp, in a landmark
 * of its own, since the slot stands past the page's main landmark.
 */
const closes = () => {
  const { frontmatter, page } = useData()
  const closing = frontmatter.value[CLOSING_KEY] as unknown
  return typeof closing === 'string' ? (
    <section aria-label='Where this page leads'>
      <Figure at={page.value.relativePath} name={closing} />
    </section>
  ) : null
}

/**
 * The rule that brings the sidebar over a page opening on a splash, which
 * keeps the sidebar hidden until the reader asks for it.
 */
const ruled = () => (useData().frontmatter.value.pageClass === SPLASH ? <SidebarRule /> : null)

/**
 * Sets the ready mark on the page's root element once the flush that renders
 * the last late component ends, after each component's own mounted hooks run.
 */
const ready = (): void => {
  void nextTick(() => {
    document.documentElement.setAttribute(READY, '')
  })
}

/**
 * The default theme's layout with the site's own pieces in its slots, meaning
 * the marks, the switch that holds and plays the drawings at the bar's end, the
 * drawing a page closes on, the rule a splash brings its sidebar over with, and
 * the page a reader meets at an address the site carries no page for. The front
 * page is the site's own `Home`, which the theme registers under the home
 * layout's name.
 */
export const filled = (): VNode => (
  <DefaultTheme.Layout>
    {{
      'doc-after': closes,
      'layout-top': ruled,
      'nav-bar-content-after': () => <MotionSwitch />,
      'nav-bar-title-before': () => <img alt='tidemark' class='logo' src={MARKS.monogram} />,
      'not-found': () => <NotFound />
    }}
  </DefaultTheme.Layout>
)

/**
 * The filled layout under a suspense boundary, which counts each component the
 * page loads late, nested ones included, and marks the page ready once the
 * last of them renders.
 */
export const Layout = (): VNode => <Suspense onResolve={ready}>{{ default: filled }}</Suspense>

/**
 * Starts what marks the page for its sheets, run once from the theme's setup.
 */
export function useLayout(): void {
  useKeyed()
  useOctober()
}
