import { type VNode, computed, defineComponent, h, mergeProps, ref } from 'vue'

import { contrast }            from '../../../../lib/shared/identity/color.ts'
import * as palette            from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }             from '../../../../lib/shared/identity/schemas.ts'
import { Choice }              from '../../../controls/choice.ts'
import { Grip }                from '../../../controls/grip.ts'
import { written }             from '../../../controls/meter.ts'
import { pager }               from '../../../controls/pager.ts'
import { everyValue }          from '../../../controls/values.ts'
import { type Role, mockPage } from './mock-page.ts'

type Meaning = (typeof palette.MEANINGS)[number]

/**
 * Where a card of the deck stands, meaning the one shown, the one just left,
 * which slides away as the next slides in, and every other, hidden.
 */
type Placing = 'left' | 'now' | 'rest'

/**
 * The share of the marker's hue it lays on each kind of part, as the custom
 * properties the widget's sheet reads.
 */
const MARKER = {
  '--tm-roles-card'    : `${WIDGETS.roles.marker.card}%`,
  '--tm-roles-rule'    : `${WIDGETS.roles.marker.rule}%`,
  '--tm-roles-surface' : `${WIDGETS.roles.marker.surface}%`,
  '--tm-roles-words'   : `${WIDGETS.roles.marker.words}%`
}
/**
 * Every role the widget pages through, meaning each named role in the order the
 * identity page lists them, while the shown and the text ramp steps filed under
 * a color stay in the table beneath.
 */
export const PAGED = palette.MEANINGS.filter(meaning => meaning.color === null)

/**
 * Where the pointer asks the seam to stand, as the percentage of the way
 * across the pages, or where it already stands on a track the page has not
 * laid out.
 */
function across(at: number, event: PointerEvent, seam: HTMLElement | undefined): number {
  const box = seam?.getBoundingClientRect()
  return box?.width ? (event.clientX - box.left) / box.width * 100 : at
}

/**
 * The card for one role, which names it and its kind, says what it colors,
 * and gives a line for each scheme with the color it takes there, drawn on
 * that scheme's page, and the contrast a role setting words keeps on it.
 */
const card = ({ role, says }: Meaning, placing: Placing): VNode => h('div', {
  class : ['tm-card', 'tm-roles-card', `tm-roles-${placing}`],
  inert : placing !== 'now',
  key   : role,
  style : { '--tm-card-hue': palette.swatch(role) }
}, [
  h('div', { class: 'tm-card-band tm-roles-band' }, [
    h('span', { class: 'tm-caps' }, role),
    h('span', { class: 'tm-caps tm-roles-kind' }, kindOf(role))
  ]),
  h('div', { class: 'tm-roles-says' }, [
    h('p', {}, says),
    h('div', { class: 'tm-roles-rows' }, palette.SCHEMES.map(scheme => line(role, scheme)))
  ])
])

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
const line = (role: Role, scheme: palette.Scheme): VNode => h('div', {
  class : 'tm-roles-line',
  style : { '--tm-roles-edge': palette.swatchUnder(WIDGETS.roles.marker.hue, scheme) }
}, [
  h('span', { class: 'tm-caps' }, scheme),
  h('span', { class: 'tm-roles-sample', style: palette.scopedTo(scheme) }, [sample(role)]),
  h('code', {}, takes(role, scheme)),
  kindOf(role) === 'text' ? ratio(role as palette.RoleName, scheme) : h('span')
])

/**
 * The contrast a role setting words keeps on its scheme's page, marked short
 * where it falls below the ratio WCAG asks of text.
 */
function ratio(role: palette.RoleName, scheme: palette.Scheme): VNode {
  const reading = contrast(palette.shadeOf(role, scheme), palette.shadeOf('page', scheme))
  return h('span', {
    class: ['tm-caps', 'tm-roles-ratio', { 'tm-roles-short': !reading.text }]
  }, written(reading.ratio))
}

/**
 * The role drawn small on its scheme's page, as words in its color, a rule
 * across the page, or a patch of the surface it colors.
 */
function sample(role: Role): VNode {
  const painted = palette.swatch(role)
  if (kindOf(role) === 'text') return h('span', { class: 'tm-roles-words', style: { color: painted } }, 'Aa')
  const shape   = role === 'rule' ? 'tm-roles-stroke' : 'tm-roles-patch'
  return h('i', { class: shape, style: { background: painted } })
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
 * last moved, forward or back, beside what moves it, whether the pager's
 * dots, which are one radio group, or its turns back and on, which wrap at
 * either end.
 */
function useDeck() {
  const roles = PAGED.map(meaning => meaning.role)
  const at    = ref(0)
  const left  = ref<number>()
  const going = ref(1)
  const moved = ref(false)
  const go    = (to: number, toward: number): void => {
    const next = (to + roles.length) % roles.length
    if (next === at.value) return
    left.value  = at.value
    at.value    = next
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
    choice  : new Choice(chosen, roles),
    chosen  : chosen,
    going   : going,
    moved   : moved,
    placing : (index: number): Placing => index === at.value ? 'now' : index === left.value ? 'left' : 'rest',
    roles   : roles,
    turn    : (by: number) => { go(at.value + by, by) }
  }
}

/**
 * The page drawn under both schemes at once, the light one beneath and the
 * dark one over it from the seam on, with a grip on the seam a reader drags,
 * presses anywhere on the page to sweep, or steps with the keys, where the
 * marker lies on whatever the role `lit` colors.
 */
const Seam = defineComponent({
  name  : 'Seam',
  props : { lit: { required: true, type: String } },

  setup(props) {
    const cut  = ref(WIDGETS.roles.seam.at)
    const seam = ref<HTMLElement>()
    const grip = new Grip(cut, {
      fromPointer : event => across(cut.value, event, seam.value),
      label       : 'Seam between the light page and the dark one',
      max         : 100,
      min         : 0,
      pans        : true,
      step        : WIDGETS.roles.seam.step,
      valueText   : at => `${Math.round(at)}% light, ${100 - Math.round(at)}% dark`
    })
    return () => h('div', mergeProps(grip.track, {
      class : ['tm-roles-seam', {
        'tm-roles-dragging' : grip.dragging.value,
        'tm-roles-sweeping' : grip.sweeping.value
      }],
      ref   : seam,
      style : { '--tm-roles-cut': `${cut.value}%` }
    }), [
      mockPage(props.lit as Role, 'light'),
      h('div', { class: 'tm-roles-over' }, [mockPage(props.lit as Role, 'dark')]),
      h('i', { class: 'tm-roles-handle' }),
      h('span', mergeProps(grip.slider, { class: 'tm-roles-knob' }), [h('i'), h('i')]),
      h('span', { 'aria-hidden': 'true', class: 'tm-caps tm-roles-edge tm-roles-edge-light' }, 'Light'),
      h('span', { 'aria-hidden': 'true', class: 'tm-caps tm-roles-edge tm-roles-edge-dark' }, 'Dark')
    ])
  }
})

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
    return () => h('div', { class: 'tm-roles', style: MARKER }, [
      h(Seam, { lit: deck.chosen.value }),
      pager({ choice: deck.choice, items: deck.roles, label: 'Roles', shown: deck.chosen.value, turn: deck.turn }),
      h('div', {
        class : ['tm-roles-deck', { 'tm-roles-moved': deck.moved.value }],
        style : { '--tm-roles-going': deck.going.value }
      }, PAGED.map((meaning, index) => card(meaning, deck.placing(index)))),
      everyValue(slots.default)
    ])
  }
})
