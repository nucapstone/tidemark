import * as svg                                    from '@tidemark/kit/drawing'
import { Reach, WORDS, ring }                      from '@tidemark/kit/chrome'
import { tv }                                      from 'tailwind-variants/lite'
import { useData }                                 from 'vitepress'
import { type VNode, defineComponent, shallowRef } from 'vue'

import { HUES, type Kind }                         from '../../../lib/shared/data/credits.ts'
import { CREDITS_KEY, type Credit, type Credited } from '../../../lib/shared/site/content-schemas.ts'
import { Playing }                                 from './playing.ts'
import { BOX, POSTERS }                            from './posters.ts'
import { Seals }                                   from './seals.tsx'

/**
 * The parts of the Credits. A card holds a wall of tiles, one for each kind,
 * its poster inside a narrow ruled margin of paper on the left of the kind's
 * name ruled in its hue and its sources, one tile to a row on a phone, two
 * abreast on a tablet, and three on a desktop, each poster widening with its
 * tile. The detail of the source a reader reaches stands beneath a hairline,
 * only as tall as its own words, and a strip beneath a second hairline closes
 * on the offer and the link to the license notices, the link dropping beneath
 * the words on a phone. A source's swatch is an outlined square in its kind's
 * hue, which a press fills and turns onto its corner.
 */
const PARTS = tv({
  slots: {
    base    : 'mt-24 mb-8',
    card    : '@container overflow-hidden rounded-12 bg-raised shadow-groove',
    cited   : 'm-0 text-15/1.55 text-pretty wrap-anywhere text-ink',
    figure  : 'm-0',
    heading : 'mx-0 mt-0 mb-6 border-b-2 border-hue pb-4 font-title text-18/1.2 font-400 text-ink',
    kind    : 'grid grid-cols-mark items-start gap-16',
    label   : 'm-0 caps text-hue-ink',
    list    : 'm-0 grid list-none gap-2 p-0',
    name    : 'min-w-0 font-text text-15/1.4 decoration-hue decoration-2 underline-offset-4 group-aria-pressed/source:underline',
    note    : 'grid min-w-0 gap-8 border-t border-rule px-22 pt-18 pb-20 @max-480:px-16',
    notices : 'rounded-pill border border-link px-16 py-6 caps text-link no-underline duration-hover hover:ground-link/10 motion-safe:transition',
    said    : 'm-0 text-14/1.5 wrap-anywhere text-quiet',
    source  : 'group/source flex w-full min-w-0 cursor-pointer items-center gap-8 border-0 bg-transparent p-0 text-start text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link',
    stand   : 'min-w-0',
    title   : 'm-0 font-title text-21/1.2 font-400 text-ink',
    year    : 'flex-none caps text-quiet tabular-nums',

    closing: [
      'grid grid-cols-tile items-center gap-16 border-t border-rule px-22 pt-14 pb-16 *:not-last:m-0',
      '*:not-last:text-15/1.5 *:not-last:text-quiet @max-480:grid-cols-1 @max-480:justify-items-start',
      '@max-480:px-16'
    ],

    poster: [
      'group aspect-320/300 w-96 min-w-0 bg-raised p-6 outline-2 -outline-offset-2 outline-ink',
      '*:block *:size-full @min-640:w-112 @min-960:w-136'
    ],

    swatch: [
      'size-10 flex-none rounded-3 border-2 border-hue duration-hover motion-safe:transition',
      'group-aria-pressed/source:scale-90 group-aria-pressed/source:rotate-45 group-aria-pressed/source:bg-hue'
    ],

    wall: [
      'grid grid-cols-1 items-start gap-x-32 gap-y-22 px-22 pt-20 pb-22 @max-480:px-16 @max-480:pt-16',
      '@max-480:pb-18 @min-640:grid-cols-2 @min-960:grid-cols-3'
    ]
  }
})
/**
 * The hue `kind` sets on its list, its poster, and its note.
 */
const tinted = (kind: Kind): Record<string, string> => ({ '--tm-hue': `var(--tm-${HUES[kind]}-shown)` })

/**
 * One kind's tile, its poster, drawn once and playing while the kind is held,
 * on the left of its name and its sources, each by its short name beside the
 * year of its citation, a press setting out its citation and acknowledgment in
 * the note beneath the wall.
 */
const tile = (
  drawn   : string,
  kind    : Kind,
  playing : Playing,
  reach   : Reach<Credit>,
  sources : readonly Credit[]
): VNode => (
  <section class={PARTS().kind()} key={kind} style={tinted(kind)}>
    <div
      {...playing.handlers(kind)}
      aria-hidden='true'
      class={PARTS().poster()}
      data-playing={svg.flag(playing.plays(kind))}
      ref={playing.poster(kind)}
    >
      <svg innerHTML={drawn} stroke-linecap='round' stroke-linejoin='round' viewBox={BOX.join(' ')} />
    </div>
    <div class={PARTS().stand()}>
      <h3 class={PARTS().heading()}>{kind}</h3>
      <ul {...playing.handlers(kind)} class={PARTS().list()}>
        {sources.map(source => (
          <li key={source.key}>
            <button {...reach.marks(source)} class={PARTS().source()}>
              <span aria-hidden='true' class={PARTS().swatch()} />
              <span class={PARTS().name()}>{source.short}</span>
              <span class={PARTS().year()}>{source.year}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  </section>
)

/**
 * The note setting out one source, its kind in its hue over its short name
 * and year, its citation, and the acknowledgment its terms ask of work using
 * its data, or who produced the data where they ask for none.
 */
const note = (source: Credit): VNode => (
  <div class={PARTS().note()} key={source.key} style={tinted(source.kind)}>
    <p class={PARTS().label()}>{source.kind}</p>
    <p class={PARTS().title()}>{`${source.short} ${source.year}`}</p>
    <p class={PARTS().cited()} innerHTML={source.citation} />
    <p class={PARTS().said()} innerHTML={source.acknowledgment} />
  </div>
)

/**
 * The Data overview's Credits as one widget. The seals of the sources whose
 * licenses require their credit open it, and a card credits every other
 * source, each kind of data standing as a tile, its poster drawn in one
 * family, a fine ink line on paper inside a narrow ruled margin, beside its
 * sources by short name and year. Pressing a source sets out its citation and
 * acknowledgment beneath the wall, and reaching one shows it there until the
 * reader lets go. Holding a source or a poster plays that poster's motion for
 * the length of the hold, from rest back to rest. The offer of the coastline's
 * cut and the link to the license notices close the card, and the list of
 * every source's notice the region holds stays folded shut beneath it.
 */
export const Credits = defineComponent({
  name  : 'Credits',
  slots : WORDS,

  setup(_, { slots }) {
    const { frontmatter }           = useData()
    const { kinds, seals, sources } = frontmatter.value[CREDITS_KEY] as Credited
    const drawn                     = Object.fromEntries(kinds.map(kind => [kind, POSTERS[kind]()]))
    const grouped                   = Map.groupBy(sources, ({ kind }) => kind)
    const reach                     = new Reach(shallowRef(sources.find(({ kind }) => kind === kinds[0])!))
    const playing                   = new Playing()
    return () => {
      const words  = slots.default?.() ?? []
      const notice = words.filter(word => word.type === 'ul')
      return (
        <div class={PARTS().base()}>
          <Seals sealed={seals} />
          <figure class={PARTS().figure()}>
            <div class={PARTS().card()}>
              <div class={PARTS().wall()}>
                {kinds.map(kind => tile(drawn[kind]!, kind, playing, reach, grouped.get(kind) ?? []))}
              </div>
              <div aria-live='polite'>{note(reach.shown.value)}</div>
              <figcaption class={PARTS().closing()}>
                {words.filter(word => word.type !== 'ul')}
                <a class={PARTS().notices()} href='/CREDITS.md'>License notices</a>
              </figcaption>
            </div>
          </figure>
          <details class='tm-values'>
            <summary class='caps'>{ring()}Every source’s notice in full</summary>
            {notice}
          </details>
        </div>
      )
    }
  }
})
