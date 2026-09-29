import { useClipboard, useElementSize, usePreferredReducedMotion }           from '@vueuse/core'
import { type Ref, type VNode, Transition, defineComponent, h, ref, watch } from 'vue'

import { contrast, unscaled } from '../../../../lib/shared/identity/color.ts'
import { WIDGETS }            from '../../../../lib/shared/identity/schemas.ts'
import * as palette           from '../../../../lib/shared/palette.ts'
import { CURVE, DURATIONS }   from '../../../../lib/shared/timing.ts'
import { Meter }              from '../../../controls/meter.ts'
import { Stack }              from '../../../controls/stack.ts'

type Rung = (typeof palette.RAMP_STEPS)[keyof typeof palette.RAMP_STEPS]

/**
 * What the bar beneath the card reads beyond the picked color or ramp step,
 * meaning the elements a repaint and a measure reach, the track's width as the
 * page lays it out, and whether the knot and the ticks jump to their places, as
 * they do once that width changes, rather than glide there.
 */
interface Barred {
  knot  : Ref<HTMLElement | undefined>
  still : boolean
  track : Ref<HTMLElement | undefined>
  width : number
}

/**
 * The curve the first leg of a repaint eases along, the site's own, written
 * as the timing function the Web Animations API reads.
 */
const EASED   = `cubic-bezier(${CURVE.join(', ')})`
/**
 * Each ramp step's color, name, and mix, looked up by any color's token, under
 * which a declared color finds nothing.
 */
const RUNGS   = palette.RAMP_STEPS as Partial<Record<palette.PaletteName, Rung>>
/**
 * The most colors any one ladder holds, a declared color beside its ramp steps,
 * which is how many ticks the bar keeps.
 */
const TICKS   = Math.max(...Object.values(palette.LADDERS).map(ladder => ladder.length))
/**
 * Every color and every ramp step the palette holds.
 */
const TOKENS  = Object.keys(palette.PALETTE) as palette.PaletteName[]

/**
 * Where a color or a ramp step stands along a bar `width` wide, in whole
 * pixels.
 */
const along = (token: palette.PaletteName, width: number): string =>
  `${Math.round(palette.ALONG[token] / 100 * width)}px`

/**
 * The bar beneath the card, a rule from black through the picked color to
 * white, ticked at the color and at each of its ramp steps and knotted at the
 * one picked, where the rule's middle, the knot, and the ticks each glide to a
 * newly picked color or ramp step.
 */
function bar(barred: Barred, token: palette.PaletteName): VNode {
  const color = colorOf(token)
  return h('div', { class: ['tm-card-well', 'tm-palette-bar', { 'tm-palette-still': barred.still }] }, [
    h('div', { class: 'tm-palette-track', ref: barred.track }, [
      h('i', { class: 'tm-palette-rule', style: { '--tm-palette-middle': palette.PALETTE[color] } }),
      ...ticks(color, barred.width),
      h('i', {
        class : 'tm-palette-knot',
        ref   : barred.knot,
        style : { '--tm-palette-at': along(token, barred.width), backgroundColor: palette.PALETTE[token] }
      })
    ]),
    h('div', { class: 'tm-palette-ends' }, [
      h('span', { class: 'tm-caps' }, 'Black'),
      h('span', { class: 'tm-caps' }, 'White')
    ])
  ])
}

/**
 * The declared color a ramp step is filed under, or the color itself.
 */
export const colorOf = (token: palette.PaletteName): palette.DeclaredName =>
  (RUNGS[token]?.color ?? token) as palette.DeclaredName

/**
 * One line of words on the card, which dissolves into the next as a new color
 * or ramp step is picked, the two sharing one place while they cross.
 */
const crossed = (kind: string, words: string): VNode => h('span', { class: ['tm-palette-slot', kind] }, [
  h(Transition, { name: 'tm-palette-cross', onBeforeLeave: gone }, () => h('span', { key: words }, words))
])

/**
 * The frames a repaint runs through, easing from the color shown along the
 * site's curve, and for a ramp step that keeps less than all its chroma,
 * through the whole mix at `WIDGETS.palette.drain.at` of the way and on to the
 * ramp step itself.
 */
function frames(from: string, to: string, through?: string): Keyframe[] {
  return through === undefined
    ? [{ backgroundColor: from, easing: EASED }, { backgroundColor: to }]
    : [
      { backgroundColor: from, easing: EASED },
      { backgroundColor: through, easing: 'ease-in-out', offset: WIDGETS.palette.drain.at },
      { backgroundColor: to }
    ]
}

/**
 * Hides a line of words that is leaving from a screen reader, which would
 * otherwise read it beside the line taking its place.
 */
const gone = (element: Element): void => { element.setAttribute('aria-hidden', 'true') }

/**
 * The contrast a color keeps on a scheme's page.
 */
const onPage = (color: string, scheme: palette.Scheme): number =>
  contrast(color, palette.shadeOf('page', scheme)).ratio

/**
 * Carries `element` from the color it shows to the one `token` names, and a
 * ramp step that keeps less than all its chroma through its whole mix first, so
 * the chroma it gives up drains out once the mix has landed. A repaint begun
 * while another runs starts from wherever that one had reached and paints over
 * it until it ends.
 */
function repaint(element: HTMLElement, token: palette.PaletteName): void {
  const from    = getComputedStyle(element).backgroundColor
  const rung    = RUNGS[token]
  const through = rung && rung.step.chroma < 1 ? unscaled(palette.PALETTE[rung.color], rung.step) : undefined
  element.animate(frames(from, palette.PALETTE[token], through), {
    duration : through === undefined ? DURATIONS.settle : WIDGETS.palette.drain.length,
    easing   : 'linear'
  })
}

/**
 * Every place the palette sets one color or ramp step, meaning each role that
 * takes it and under which scheme, each mark, and each place in the series.
 */
const said = (token: palette.PaletteName): VNode => h('div', { class: 'tm-palette-note', key: token },
  palette.USES[token].length > 0
    ? [
      h('span', { class: 'tm-caps tm-palette-set' }, 'Set in'),
      ...palette.USES[token].map(use => h('span', { class: 'tm-caps tm-palette-use' }, use))
    ]
    : [h('span', { class: 'tm-palette-set' }, 'No role, mark, or series takes it.')])

/**
 * A tick for a color and for each of its ramp steps, the color itself ringed
 * rather than filled, where every tick past the end of its ladder fades out at
 * the last one, so the ticks glide from one color's ladder to another's.
 */
function ticks(color: palette.DeclaredName, width: number): VNode[] {
  const ladder = palette.LADDERS[color]
  return Array.from({ length: TICKS }, (_, slot) => h('i', {
    class : ['tm-palette-tick', { 'tm-palette-gone': !ladder[slot], 'tm-palette-root': ladder[slot] === color }],
    key   : slot,
    style : { '--tm-palette-at': along(ladder[Math.min(slot, ladder.length - 1)]!, width) }
  }))
}

/**
 * The card for the picked color or ramp step, which stays in place as a reader
 * picks, its swatch and the bar's knot gliding to the new color, its words
 * dissolving into the new ones, and its meters gliding to the contrast the
 * color keeps on each scheme's page, with a button that copies the CSS deriving
 * it. Its foot lists where the palette sets the color, at the height of the
 * longest list.
 */
export const ColorCard = defineComponent({
  name  : 'ColorCard',
  props : { step: { required: true, type: String } },

  setup(props) {
    const swatch    = ref<HTMLElement>()
    const knot      = ref<HTMLElement>()
    const track     = ref<HTMLElement>()
    const still     = ref(true)
    const motion    = usePreferredReducedMotion()
    const clipboard = useClipboard({ legacy: true })
    const { width } = useElementSize(track, { height: 0, width: 0 }, { box: 'border-box' })

    watch(() => Math.round(width.value), () => { still.value = true })
    watch(() => props.step, token => {
      still.value = false
      if (motion.value === 'reduce') return
      for (const painted of [swatch.value!, knot.value!]) repaint(painted, token as palette.PaletteName)
    })

    return () => {
      const token = props.step as palette.PaletteName
      const hex   = palette.PALETTE[token]
      return h('div', { class: 'tm-card tm-palette-card' }, [
        h('div', { class: 'tm-palette-face' }, [
          h('div', {
            class : 'tm-palette-swatch',
            ref   : swatch,
            style : { backgroundColor: hex, color: palette.swatch(palette.INKS[token]) }
          }, [crossed('tm-caps', RUNGS[token]?.name ?? 'base'), crossed('tm-palette-hex', hex)]),
          h('div', { class: 'tm-palette-body' }, [
            h('div', { class: 'tm-palette-head' }, [
              crossed('tm-palette-name', palette.NAMES[token]),
              h('button', {
                class   : 'tm-button tm-button-compact tm-palette-copy',
                onClick : () => clipboard.copy(palette.EXPRESSIONS[token] ?? hex),
                type    : 'button'
              }, clipboard.copied.value ? 'Copied' : 'Copy CSS')
            ]),
            crossed('tm-caps tm-palette-says', palette.RECIPES[token]),
            h('div', { class: 'tm-palette-meters' }, palette.SCHEMES.map(scheme =>
              h(Meter, { key: scheme, label: `On ${scheme}`, ratio: onPage(hex, scheme) })))
          ])
        ]),
        h(Stack, { shown: token }, () => TOKENS.map(said)),
        bar({ knot: knot, still: still.value, track: track, width: Math.round(width.value) }, token)
      ])
    }
  }
})
