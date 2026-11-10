import * as svg                                    from '@tidemark/kit/drawing'
import { Reach, WORDS, ring }                      from '@tidemark/kit/chrome'
import { Stack }                                   from '@tidemark/kit/controls'
import { tv }                                      from 'tailwind-variants/lite'
import { useData }                                 from 'vitepress'
import { type VNode, defineComponent, shallowRef } from 'vue'

import { HUES, type Kind }                         from '../../../lib/shared/data/credits.ts'
import { CREDITS_KEY, type Credit, type Credited } from '../../../lib/shared/site/content-schemas.ts'
import { Playing }                                 from './playing.ts'
import { BOX, POSTERS }                            from './posters.ts'

/**
 * The parts of the Credits. A card holds the wall of the posters, each
 * inside a narrow ruled margin of paper, two abreast and meeting in the
 * middle, each under its kind's sources and the kind's name ruled in its
 * hue, then the note setting out the source a reader reaches, and a strip
 * closing on the offer and the link to the license notices. A source's swatch
 * is an outlined square in its kind's hue, which a press fills and turns
 * onto its corner. The left kind of each pair keeps its list and its poster
 * to the right edge, facing its partner, until a phone sets every list on
 * the left.
 */
const PARTS = tv({
  slots: {
    base    : 'mt-24 mb-8',
    card    : '@container overflow-hidden rounded-12 bg-raised shadow-groove',
    cited   : 'm-0 text-15/1.55 text-pretty wrap-anywhere text-ink',
    closing : 'grid grid-cols-tile items-center gap-16 bg-sunken px-18 py-14 *:not-last:m-0 *:not-last:text-15/1.5 *:not-last:text-quiet max-40:grid-cols-1',
    figure  : 'm-0',
    heading : 'mx-0 mt-0 mb-6 border-b-2 border-hue pb-4 font-title text-18/1.2 font-400 text-ink',
    kind    : 'm-0 caps text-hue-ink',
    list    : 'm-0 grid list-none gap-2 p-0',
    name    : 'min-w-0 truncate font-text text-15/1.4 decoration-hue decoration-2 underline-offset-4 group-aria-pressed/source:underline',
    note    : 'grid min-w-0 gap-8 border-t border-rule px-22 pt-18 pb-20 max-40:px-16',
    notices : 'rounded-pill border border-link px-16 py-6 caps text-link no-underline duration-hover hover:ground-link/10 motion-safe:transition',
    said    : 'm-0 text-14/1.5 wrap-anywhere text-quiet',
    source  : 'group/source flex w-full min-w-0 cursor-pointer items-center gap-8 border-0 bg-transparent p-0 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link',
    stand   : 'min-w-0',
    title   : 'm-0 font-title text-21/1.2 font-400 text-ink',
    wall    : 'grid credits-wall items-start gap-x-16 gap-y-12 px-16 pt-16 pb-18',
    year    : 'flex-none caps text-quiet tabular-nums',

    poster: [
      'group aspect-320/300 credits-poster min-w-0 bg-raised p-6 outline-2 -outline-offset-2 outline-ink',
      '*:block *:size-full'
    ],

    swatch: [
      'size-10 flex-none rounded-3 border-2 border-hue duration-hover motion-safe:transition',
      'group-aria-pressed/source:scale-90 group-aria-pressed/source:rotate-45 group-aria-pressed/source:bg-hue'
    ]
  },

  variants: {
    inner: {
      false : { poster: '@max-480:justify-self-stretch' },
      true  : {
        stand  : 'text-right @max-480:text-left',
        poster : 'justify-self-end @max-480:justify-self-stretch',
        source : 'flex-row-reverse @max-480:flex-row'
      }
    }
  }
})

/**
 * Where a kind's list and poster stand on the wall, by the order of its kind,
 * the first of each pair on the wall's left.
 */
const placed = (at: number): { area: (part: 'l' | 'p') => string, inner: boolean } =>
  ({ area: part => `${part}${at}`, inner: at % 2 === 0 })

/**
 * The hue `kind` sets on its list, its poster, and its note.
 */
const tinted = (kind: Kind): Record<string, string> => ({ '--tm-hue': `var(--tm-${HUES[kind]}-shown)` })

/**
 * One kind's poster, drawn once, which plays while the kind is held.
 */
const poster = (kind: Kind, at: number, playing: Playing, drawn: string): VNode => {
  const { area, inner } = placed(at)
  return (
    <div
      {...playing.handlers(kind)}
      aria-hidden='true'
      class={PARTS({ inner }).poster()}
      data-playing={svg.flag(playing.plays(kind))}
      ref={playing.poster(kind)}
      style={{ ...tinted(kind), gridArea: area('p') }}
    >
      <svg innerHTML={drawn} stroke-linecap='round' stroke-linejoin='round' viewBox={BOX.join(' ')} />
    </div>
  )
}

/**
 * One kind's sources under its name, each by its short name beside the year
 * of its citation, a press setting out its citation and acknowledgment in the
 * note beneath the wall.
 */
const listed = (kind: Kind, at: number, sources: readonly Credit[], reach: Reach<Credit>, playing: Playing): VNode => {
  const { area, inner } = placed(at)
  const parts           = PARTS({ inner })
  return (
    <div class={parts.stand()} style={{ ...tinted(kind), gridArea: area('l') }}>
      <h3 class={parts.heading()}>{kind}</h3>
      <ul {...playing.handlers(kind)} class={parts.list()}>
        {sources.map(source => (
          <li key={source.key}>
            <button {...reach.marks(source)} class={parts.source()}>
              <span aria-hidden='true' class={parts.swatch()} />
              <span class={parts.name()}>{source.short}</span>
              <span class={parts.year()}>{source.year}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The note setting out one source, its kind in its hue over its short name
 * and year, its citation, and the acknowledgment its terms ask of work using
 * its data, or who produced the data where they ask for none.
 */
const note = (source: Credit): VNode => (
  <div class={PARTS().note()} key={source.key} style={tinted(source.kind)}>
    <p class={PARTS().kind()}>{source.kind}</p>
    <p class={PARTS().title()}>{`${source.short} ${source.year}`}</p>
    <p class={PARTS().cited()} innerHTML={source.citation} />
    <p class={PARTS().said()} innerHTML={source.acknowledgment} />
  </div>
)

/**
 * The Data overview's Credits as one widget. Each kind of data stands as a
 * poster drawn in one family, a fine ink line on paper inside a narrow ruled
 * margin, beside its sources by short name and year. Pressing a source sets
 * out its citation and acknowledgment beneath the wall, and reaching one
 * shows it there until the reader lets go. Holding a source or a poster plays
 * that poster's motion for the length of the hold, from rest back to rest.
 * The offer of the coastline's cut and the link to the license notices close
 * the widget, and the list of every source's notice the region holds stays
 * folded shut beneath it.
 */
export const Credits = defineComponent({
  name  : 'Credits',
  slots : WORDS,

  setup(_, { slots }) {
    const { frontmatter }     = useData()
    const { kinds, sources }  = frontmatter.value[CREDITS_KEY] as Credited
    const drawn               = Object.fromEntries(kinds.map(kind => [kind, POSTERS[kind]()]))
    const grouped             = Map.groupBy(sources, ({ kind }) => kind)
    const ordered             = kinds.flatMap(kind => grouped.get(kind) ?? [])
    const reach               = new Reach(shallowRef(ordered[0]!))
    const playing             = new Playing()
    return () => {
      const words  = slots.default?.() ?? []
      const notice = words.filter(word => word.type === 'ul')
      return (
        <div class={PARTS().base()}>
          <figure class={PARTS().figure()}>
            <div class={PARTS().card()}>
              <div class={PARTS().wall()}>
                {kinds.flatMap((kind, at) => [
                  listed(kind, at, grouped.get(kind) ?? [], reach, playing),
                  poster(kind, at, playing, drawn[kind]!)
                ])}
              </div>
              <Stack aria-live='polite' shown={reach.shown.value.key}>{{ default: () => ordered.map(note) }}</Stack>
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
