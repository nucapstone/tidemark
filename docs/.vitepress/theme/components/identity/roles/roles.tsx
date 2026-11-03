import { everyValue }                                 from '@tidemark/kit/chrome'
import { Pager, written }                             from '@tidemark/kit/controls'
import { flag }                                       from '@tidemark/kit/drawing'
import { tv }                                         from 'tailwind-variants/lite'
import { type VNode, computed, defineComponent, ref } from 'vue'

import { contrast }  from '../../../../lib/shared/identity/color.ts'
import * as palette  from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }   from '../../../../lib/shared/identity/schemas.ts'
import type { Role } from './mock-page.tsx'
import { Seam }      from './seam.tsx'

type Meaning = (typeof palette.MEANINGS)[number]

/**
 * Where a card of the deck stands, meaning the one shown, the one just left,
 * which slides away as the next slides in, and every other, hidden.
 */
type Placing = 'left' | 'now' | 'rest'

/**
 * The parts of the deck, every card in one cell so the deck keeps the height
 * of its tallest. Once a reader moves, the card shown slides in from the side
 * the deck moved toward while the card left slides away to the other. A card
 * names its role and its kind on a band in the role's color, says what the
 * role colors, and gives a line for each scheme ruled in the marker's hue as
 * that scheme sets it, with the role drawn small on that scheme's page, the
 * color it takes there, and for a role setting words, the contrast it keeps,
 * marked short below the ratio WCAG asks of text.
 */
const PARTS = tv({
  slots: {
    band   : 'tm-card-band flex items-baseline gap-10 px-14 pt-9 pb-8',
    card   : 'tm-card col-start-1 row-start-1 grid grid-rows-banded text-14.4/1.55',
    line   : 'grid grid-cols-sampled items-center gap-10 border-l-2 border-hue py-4 pl-10',
    patch  : 'size-3/5 rounded-4 ring-1 ring-rule',
    ratio  : 'tm-caps rounded-pill border px-7 py-4 leading-1 whitespace-nowrap',
    rows   : 'mt-4 grid gap-6',
    sample : 'grid h-28 place-items-center rounded-4 bg-page text-ink ring-1 ring-rule',
    says   : 'grid gap-8 px-14 pt-12 pb-13 text-quiet',
    stroke : 'h-2 w-7/10',
    words  : 'font-text text-20/1 font-400 italic'
  },

  variants: {
    moved   : { false: {}, true: {} },
    placing : { left: { card: 'invisible opacity-0' }, now: { card: 'visible opacity-100' }, rest: { card: 'invisible opacity-0' } },
    short   : { false: { ratio: 'edge-celadon-text/40 text-celadon-text' }, true: { ratio: 'edge-apricot-text/40 text-apricot-text' } }
  },

  compoundVariants: [
    { class: { card: 'motion-safe:animate-card-arrives' }, moved: true, placing: 'now' },
    { class: { card: 'motion-safe:animate-card-leaves' }, moved: true, placing: 'left' }
  ]
})

/**
 * Every role the widget pages through, meaning each named role in the order the
 * identity page lists them, while the shown and the text ramp steps filed under
 * a color stay in the table beneath.
 */
export const PAGED = palette.MEANINGS.filter(meaning => meaning.color === null)

/**
 * The card for one role, which names it and its kind, says what it colors,
 * and gives a line for each scheme with the color it takes there, drawn on
 * that scheme's page, and the contrast a role setting words keeps on it.
 */
const card = ({ role, says }: Meaning, placing: Placing, moved: boolean): VNode => (
  <div
    class={PARTS({ moved, placing }).card()}
    data-placing={placing}
    inert={placing !== 'now'}
    key={role}
    style={{ '--tm-card-hue': palette.swatch(role) }}
  >
    <div class={PARTS().band()}>
      <span class='tm-caps'>{role}</span>
      <span class='tm-caps ml-auto'>{kindOf(role)}</span>
    </div>
    <div class={PARTS().says()}>
      <p class='m-0'>{says}</p>
      <div class={PARTS().rows()}>{palette.SCHEMES.map(scheme => line(role, scheme))}</div>
    </div>
  </div>
)

/**
 * The kind of role, a ground, a mark, or words, as its declaration files it,
 * or translucent for a role laid over whatever sits beneath it.
 */
const kindOf = (role: Role): string =>
  role in palette.ROLES ? palette.ROLES[role as palette.RoleName].kind : 'translucent'

/**
 * One scheme's line on a role's card, ruled in the marker's hue as that
 * scheme sets it.
 */
const line = (role: Role, scheme: palette.Scheme): VNode => (
  <div class={PARTS().line()} data-line={scheme} style={{ '--tm-hue': palette.swatchUnder(WIDGETS.roles.marker.hue, scheme) }}>
    <span class='tm-caps'>{scheme}</span>
    <span class={PARTS().sample()} style={palette.scopedTo(scheme)}>{sample(role)}</span>
    <code class='justify-self-start'>{takes(role, scheme)}</code>
    {kindOf(role) === 'text' ? ratio(role as palette.RoleName, scheme) : <span />}
  </div>
)

/**
 * The contrast a role setting words keeps on its scheme's page, marked short
 * where it falls below the ratio WCAG asks of text.
 */
function ratio(role: palette.RoleName, scheme: palette.Scheme): VNode {
  const reading = contrast(palette.shadeOf(role, scheme), palette.shadeOf('page', scheme))
  return <span class={PARTS({ short: !reading.text }).ratio()} data-ratio='' data-short={flag(!reading.text)}>{written(reading.ratio)}</span>
}

/**
 * The role drawn small on its scheme's page, as words in its color, a rule
 * across the page, or a patch of the surface it colors.
 */
function sample(role: Role): VNode {
  const painted = palette.swatch(role)
  if (kindOf(role) === 'text') return <span class={PARTS().words()} style={{ color: painted }}>Aa</span>
  return <i class={role === 'rule' ? PARTS().stroke() : PARTS().patch()} style={{ background: painted }} />
}

/**
 * The color a role takes under a scheme, as the palette names it, beside the
 * share of it a translucent role lays down.
 */
function takes(role: Role, scheme: palette.Scheme): string {
  if (role in palette.ROLES) return palette.ROLES[role as palette.RoleName][scheme]
  const mix = palette.TRANSLUCENT[role as palette.TranslucentName]
  return `${mix.color} ${mix[scheme]}%`
}

/**
 * The role the widget shows, the card shown before it, and the way the deck
 * last moved, forward or back, as the pager's dots or its turns back and on
 * move it.
 */
function useDeck() {
  const roles = PAGED.map(meaning => meaning.role)
  const at    = ref(0)
  const left  = ref<number>()
  const going = ref(1)
  const moved = ref(false)
  const go    = (to: number, toward: number): void => {
    if (to === at.value) return
    left.value  = at.value
    at.value    = to
    going.value = toward
    moved.value = true
  }
  const chosen = computed({
    get : () => roles[at.value]!,
    set : (role: Role) => {
      const to = roles.indexOf(role)
      go(to, Math.sign(to - at.value))
    }
  })
  return {
    chosen  : chosen,
    going   : going,
    moved   : moved,
    placing : (index: number): Placing => index === at.value ? 'now' : index === left.value ? 'left' : 'rest',
    roles   : roles
  }
}

/**
 * The roles' widget, one page drawn under the light scheme and the dark one
 * split by a seam a reader moves, above a deck of one card per role a reader
 * pages through, where the role on the card shown lays a Celadon marker on
 * whatever it colors on both pages. The region's own table folds shut
 * beneath it all.
 */
export const Roles = defineComponent({
  name: 'Roles',

  setup(_, { slots }) {
    const deck = useDeck()
    return () => (
      <div class='grid gap-14' data-roles=''>
        <Seam lit={deck.chosen.value} />
        <Pager
          items={deck.roles}
          label='Roles'
          onUpdate:shown={(role: Role) => { deck.chosen.value = role }}
          shown={deck.chosen.value}
        />
        <div class='grid' data-deck='' style={{ '--tm-going': deck.going.value }}>
          {PAGED.map((meaning, index) => card(meaning, deck.placing(index), deck.moved.value))}
        </div>
        {everyValue(slots.default)}
      </div>
    )
  }
})
