import { WORDS, ring }     from '@tidemark/kit/chrome'
import { tv }              from 'tailwind-variants/lite'
import { useData }         from 'vitepress'
import { defineComponent } from 'vue'

import { CREDITS_KEY, type Credited } from '../../../lib/shared/site/content-schemas.ts'
import { Seals }                      from './seals.tsx'
import { Wall }                       from './wall.tsx'

/**
 * The parts of the Credits, a card holding the wall of kinds over a closing
 * line beneath a hairline, which holds the offer and the link to the license
 * notices, the link dropping beneath the words on a phone.
 */
const PARTS = tv({
  slots: {
    base    : 'mt-24 mb-8',
    card    : '@container overflow-hidden rounded-12 bg-raised shadow-groove',
    figure  : 'm-0',
    notices : 'rounded-pill border border-link px-16 py-6 caps text-link no-underline duration-hover hover:ground-link/10 motion-safe:transition',

    closing: [
      'grid grid-cols-tile items-center gap-16 border-t border-rule px-22 pt-14 pb-16 *:not-last:m-0',
      '*:not-last:text-15/1.5 *:not-last:text-quiet @max-480:grid-cols-1 @max-480:justify-items-start',
      '@max-480:px-16'
    ]
  }
})

/**
 * The Data overview's Credits as one widget. The seals of the sources whose
 * licenses require their credit open it, and a card credits every other
 * source on a wall of the kinds of data, a strip between its two rows setting
 * out the sources of the kind a reader reaches. The offer of the coastline's
 * cut and the link to the license notices close the card, and the list of
 * every source's notice the region holds stays folded shut beneath it.
 */
export const Credits = defineComponent({
  name  : 'Credits',
  slots : WORDS,

  setup(_, { slots }) {
    const { frontmatter }           = useData()
    const { kinds, seals, sources } = frontmatter.value[CREDITS_KEY] as Credited
    return () => {
      const words = slots.default?.() ?? []
      return (
        <div class={PARTS().base()}>
          <Seals sealed={seals} />
          <figure class={PARTS().figure()}>
            <div class={PARTS().card()}>
              <Wall kinds={kinds} sources={sources} />
              <figcaption class={PARTS().closing()}>
                {words.filter(word => word.type !== 'ul')}
                <a class={PARTS().notices()} href='/CREDITS.md'>License notices</a>
              </figcaption>
            </div>
          </figure>
          <details class='tm-values'>
            <summary class='caps'>{ring()}Every source’s notice in full</summary>
            {words.filter(word => word.type === 'ul')}
          </details>
        </div>
      )
    }
  }
})
