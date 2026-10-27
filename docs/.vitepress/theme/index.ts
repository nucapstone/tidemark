import './tailwind/site.css'

import { useEventListener } from '@vueuse/core'
import type { Theme }       from 'vitepress'
import DefaultTheme         from 'vitepress/theme-without-fonts'
import { defineComponent }  from 'vue'

import 'katex/dist/katex.min.css'
import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'
import './styles/layout/tokens.css'
import './styles/layout/page.css'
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
import './styles/controls/controls.css'
import './styles/layout/motion.css'
import './styles/heights/pass.css'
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

import { FIGURE }                 from '../lib/config/placements.ts'
import { type Followed, wayBack } from '../lib/shared/citing/way.ts'
import { GlossaryTerm }           from './components/glossary/term.ts'
import { Layout }                 from './components/layout/layout.ts'
import { useOctober }             from './components/layout/season.ts'
import { opening }                from './components/openings/openings.ts'

/**
 * The citation the reader followed last, which `retarget` reads at the jump it
 * starts.
 */
let followed: Followed | undefined

/**
 * Notes the citation a click follows where the router handles the click, which
 * it does by preventing the click's default, and marks the way back at once,
 * since the router dispatches no hashchange for a jump to the address already
 * shown.
 */
const follow = ({ defaultPrevented, target }: MouseEvent): void => {
  const cited = defaultPrevented && target instanceof Element
    ? target.closest<HTMLAnchorElement>('.footnote-ref a[href]')
    : null
  if (!cited) return
  followed = { anchor: cited.nextElementSibling!.id, entry: cited.hash }
  mark()
}

/**
 * Marks the back arrow in the list of sources that returns to the citation the
 * reader followed to the entry the address names, and clears the mark from
 * every other arrow on the page.
 */
const mark = (): void => {
  const way = wayBack(location.hash, followed)
  for (const arrow of document.querySelectorAll('.footnote-backref')) {
    if (arrow.getAttribute('href') === way) arrow.setAttribute('aria-current', 'location')
    else arrow.removeAttribute('aria-current')
  }
}

/**
 * Moves the document's target to the element the address names, then marks the
 * way back from the entry a followed citation leads to. VitePress's router
 * moves to a link within the page through `history.pushState`, which leaves
 * `:target` on the element the page opened at, so each move it announces is
 * replayed as a fragment navigation to the same address, which moves no history
 * entry, and the entry's state is put back as the router left it. A move to an
 * address with no fragment is not replayed, since replaying it would reload the
 * page.
 */
const retarget = (): void => {
  if (location.hash) {
    const { state } = history
    location.replace(location.href)
    history.replaceState(state, '')
  }
  mark()
  followed = undefined
}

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
    useEventListener('hashchange', retarget)
    useEventListener('click', follow)
  },

  setup: () => {
    useOctober()
  }
} satisfies Theme
