import { h } from 'vue'

import { type SectionPage, SOUNDED } from '../../../../docs/.vitepress/lib/shared/front/plate/schemas.ts'
import type { Held }                 from '../../../../docs/.vitepress/theme/components/front/first-soundings/live.tsx'

/**
 * Each section's feature as First Soundings' suites stand it in, a button
 * holding the section's slug, whose press holds where it leads, and which says
 * whether its section is shown.
 */
export const LIVE = Object.fromEntries(SOUNDED.map(slug => [slug, {
  hint : { point: `Point in ${slug}`, touch: `Press in ${slug}` },
  view : (opener: SectionPage, shown: boolean, hold: (held: Held) => void) =>
    h('button', {
      'class'      : 'feature',
      'data-shown' : String(shown),
      'onClick'    : () => { hold({ holding: `with ${slug} held`, href: `${opener.link}#held` }) }
    }, slug)
}]))
