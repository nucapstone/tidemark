import { useClipboard, useElementSize, usePreferredReducedMotion }           from '@vueuse/core'
import { type Ref, type VNode, Transition, defineComponent, h, ref, watch } from 'vue'

import { contrast, unscaled } from '../../lib/shared/color.ts'
import { WIDGETS }            from '../../lib/shared/identity-schemas.ts'
import * as palette           from '../../lib/shared/palette.ts'
import { CURVE, DURATIONS }   from '../../lib/shared/timing.ts'
import { Meter }              from '../meter.ts'
import { Picker }             from '../picker.ts'
import { everyValue }         from '../values.ts'
import { ContrastCurve }      from './contrast-curve.ts'

type Rung = (typeof palette.STEPS)[keyof typeof palette.STEPS]

/**
 * What the bar beneath the card reads beyond the step, meaning the elements
 * a repaint and a measure reach, the track's width as the page lays it out,
 * and whether the knot and the ticks jump to their places, as they do once
 * that width changes, rather than glide there.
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
const RUNGS   = palette.STEPS as Partial<Record<palette.PaletteName, Rung>>
/**
 * The most steps any one color's ladder holds, which is how many ticks the bar
 * keeps.
 */
const TICKS   = Math.max(...Object.values(palette.LADDERS).map(ladder => ladder.length))

/**
 * Where a step stands along a bar `width` wide, in whole pixels.
 */
const along = (step: palette.PaletteName, width: number): string =>
  `${Math.round(palette.ALONG[step] / 100 * width)}px`

/**
 * The bar beneath the card, a rule from black through the picked color to
 * white, ticked at each of its steps and knotted at the one picked, where the
 * rule's middle, the knot, and the ticks each glide to a newly picked step.
 */
function bar(barred: Barred, token: palette.PaletteName): VNode {
  const color = colorOf(token)
  return h('div', { class: ['tm-card-well', 'tm-ramps-bar', { 'tm-ramps-still': barred.still }] }, [
    h('div', { class: 'tm-ramps-track', ref: barred.track }, [
      h('i', { class: 'tm-ramps-rule', style: { '--tm-ramps-middle': palette.PALETTE[color] } }),
      ...ticks(color, barred.width),
      h('i', {
        class : 'tm-ramps-knot',
        ref   : barred.knot,
        style : { '--tm-ramps-at': along(token, barred.width), backgroundColor: palette.PALETTE[token] }
      })
    ]),
    h('div', { class: 'tm-ramps-ends' }, [
      h('span', { class: 'tm-caps' }, 'Black'),
      h('span', { class: 'tm-caps' }, 'White')
    ])
  ])
}

/**
 * The declared color a step is filed under, or the color itself.
 */
const colorOf = (token: palette.PaletteName): palette.DeclaredName =>
  (RUNGS[token]?.color ?? token) as palette.DeclaredName

/**
 * One line of words on the card, which dissolves into the next as a new step
 * is picked, the two sharing one place while they cross.
 */
const crossed = (kind: string, words: string): VNode => h('span', { class: ['tm-ramps-slot', kind] }, [
  h(Transition, { name: 'tm-ramps-cross', onBeforeLeave: gone }, () => h('span', { key: words }, words))
])

/**
 * The frames a repaint runs through, easing from the color shown along the
 * site's curve, and for a step that keeps less than all its chroma, through
 * the whole mix at `WIDGETS.ramps.drain.at` of the way and on to the step itself.
 */
function frames(from: string, to: string, through?: string): Keyframe[] {
  return through === undefined
    ? [{ backgroundColor: from, easing: EASED }, { backgroundColor: to }]
    : [
      { backgroundColor: from, easing: EASED },
      { backgroundColor: through, easing: 'ease-in-out', offset: WIDGETS.ramps.drain.at },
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
 * step that keeps less than all its chroma through its whole mix first, so
 * the chroma it gives up drains out once the mix has landed. A repaint begun
 * while another runs starts from wherever that one had reached and paints
 * over it until it ends.
 */
function repaint(element: HTMLElement, token: palette.PaletteName): void {
  const from    = getComputedStyle(element).backgroundColor
  const rung    = RUNGS[token]
  const through = rung && rung.step.chroma < 1 ? unscaled(palette.PALETTE[rung.color], rung.step) : undefined
  element.animate(frames(from, palette.PALETTE[token], through), {
    duration : through === undefined ? DURATIONS.settle : WIDGETS.ramps.drain.length,
    easing   : 'linear'
  })
}

/**
 * A tick for each of a color's steps, the color itself ringed rather than
 * filled, where every tick past the end of its ladder fades out at the last
 * step, so the ticks glide from one color's steps to another's.
 */
function ticks(color: palette.DeclaredName, width: number): VNode[] {
  const ladder = palette.LADDERS[color]
  return Array.from({ length: TICKS }, (_, slot) => h('i', {
    class : ['tm-ramps-tick', { 'tm-ramps-gone': !ladder[slot], 'tm-ramps-root': ladder[slot] === color }],
    key   : slot,
    style : { '--tm-ramps-at': along(ladder[Math.min(slot, ladder.length - 1)]!, width) }
  }))
}

/**
 * The card for the picked step, which stays in place as a reader picks, its
 * swatch and the bar's knot gliding to the new color, its words dissolving
 * into the new ones, and its meters gliding to the contrast the step keeps on
 * each scheme's page, with a button that copies the CSS deriving the step.
 */
const RampCard = defineComponent({
  name  : 'RampCard',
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
      return h('div', { class: 'tm-card tm-ramps-card' }, [
        h('div', { class: 'tm-ramps-face' }, [
          h('div', {
            class : 'tm-ramps-swatch',
            ref   : swatch,
            style : { backgroundColor: hex, color: palette.swatch(palette.INKS[token]) }
          }, [crossed('tm-caps', RUNGS[token]?.name ?? 'base'), crossed('tm-ramps-hex', hex)]),
          h('div', { class: 'tm-ramps-body' }, [
            h('div', { class: 'tm-ramps-head' }, [
              crossed('tm-ramps-name', palette.NAMES[token]),
              h('button', {
                class   : 'tm-button tm-button-compact tm-ramps-copy',
                onClick : () => clipboard.copy(palette.EXPRESSIONS[token] ?? hex),
                type    : 'button'
              }, clipboard.copied.value ? 'Copied' : 'Copy CSS')
            ]),
            crossed('tm-caps tm-ramps-says', palette.RECIPES[token]),
            h('div', { class: 'tm-ramps-meters' }, palette.SCHEMES.map(scheme =>
              h(Meter, { key: scheme, label: `On ${scheme}`, ratio: onPage(hex, scheme) })))
          ])
        ]),
        bar({ knot: knot, still: still.value, track: track, width: Math.round(width.value) }, token)
      ])
    }
  }
})

/**
 * The ramps' widget, where a reader picks a color from the palette's rows and
 * then one of its steps, whether among the open row's shades or by its point
 * on the curve beneath, which plots each step's contrast on both schemes'
 * pages. The card under the curve stays in place for every pick, and the
 * region's own table folds shut beneath it all.
 */
export const Ramps = defineComponent({
  name: 'Ramps',

  setup(_, { slots }) {
    const step  = ref<palette.PaletteName>(WIDGETS.ramps.start)
    const color = ref(colorOf(WIDGETS.ramps.start))
    return () => h('div', { class: 'tm-ramps' }, [
      h(Picker, {
        'color'          : color.value,
        'label'          : 'Ramp',
        'onUpdate:color' : (picked: palette.DeclaredName) => { color.value = picked },
        'onUpdate:step'  : (picked: palette.PaletteName) => { step.value = picked },
        'step'           : step.value
      }),
      h(ContrastCurve, {
        'color'         : color.value,
        'onUpdate:step' : (picked: palette.PaletteName) => { step.value = picked },
        'step'          : step.value
      }),
      h(RampCard, { step: step.value }),
      everyValue(slots.default)
    ])
  }
})
