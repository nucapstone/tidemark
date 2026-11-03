import { Meter, Stack }     from '@tidemark/kit/controls'
import { DURATIONS, EASED } from '@tidemark/kit/drawing'
import { type UseClipboardReturn, useClipboard, useElementSize, usePreferredReducedMotion } from '@vueuse/core'
import { tv }               from 'tailwind-variants/lite'
import { type Ref, Transition, type VNode, defineComponent, ref, watch } from 'vue'

import { contrast, unscaled } from '../../../../lib/shared/identity/color.ts'
import * as palette           from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }            from '../../../../lib/shared/identity/schemas.ts'
import { bar }                from './bar.tsx'

type Rung = (typeof palette.RAMP_STEPS)[keyof typeof palette.RAMP_STEPS]

/**
 * The parts of the card: a swatch of the color or ramp step picked beside its
 * name, its mix, and a meter for each scheme's page, stacked once two meters
 * no longer fit side by side, where the face then takes the height of what it
 * holds. Each line of words dissolves into the next in one place, and the foot
 * lists where the palette sets the color.
 */
const PARTS = tv({
  slots: {
    body   : 'grid min-w-0 grid-rows-titled gap-y-4 px-14 py-12',
    face   : 'grid h-128 grid-cols-faced @max-460:h-auto',
    head   : 'flex min-w-0 items-center justify-between gap-10',
    meters : 'grid grid-cols-2 gap-12 self-end **:whitespace-nowrap @max-460:grid-cols-1',
    note   : 'flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-rule px-14 py-8',
    slot   : 'inline-grid min-w-0 *:col-start-1 *:row-start-1 *:truncate',
    swatch : 'grid grid-rows-hexed px-10 py-12 motion-safe:transition-colors motion-safe:duration-settle',
    use    : 'tm-caps rounded-3 border border-rule px-5 py-1'
  }
})

/**
 * The words each line of the card sets, beyond what every line shares.
 */
const LINES = {
  hex    : 'row-start-3 font-numerals text-11 leading-16 tabular-nums',
  name   : 'font-title text-17 leading-24 font-400',
  says   : 'tm-caps leading-16 text-quiet',
  step   : 'tm-caps leading-24'
} as const

/**
 * Each ramp step's color, name, and mix, looked up by any color's token, under
 * which a declared color finds nothing.
 */
const RUNGS  = palette.RAMP_STEPS as Partial<Record<palette.PaletteName, Rung>>
/**
 * Every color and every ramp step the palette holds.
 */
const TOKENS = Object.keys(palette.PALETTE) as palette.PaletteName[]

/**
 * The declared color a ramp step is filed under, or the color itself.
 */
export const colorOf = (token: palette.PaletteName): palette.DeclaredName =>
  (RUNGS[token]?.color ?? token) as palette.DeclaredName

/**
 * One line of words on the card, which dissolves into the next as a new color
 * or ramp step is picked, the two sharing one place while they cross.
 */
const crossed = (line: keyof typeof LINES, words: string): VNode => (
  <span class={[PARTS().slot(), LINES[line]]} data-slot={line}>
    <Transition
      enterActiveClass='motion-safe:transition-opacity motion-safe:duration-enter'
      enterFromClass='opacity-0'
      leaveActiveClass='motion-safe:transition-opacity'
      leaveToClass='opacity-0'
      onBeforeLeave={gone}
    >
      {{ default: () => <span key={words}>{words}</span> }}
    </Transition>
  </span>
)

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
 * The card's face for `token`, a swatch of it beside its name, its mix, and a
 * meter for each scheme's page, with a button that copies the CSS deriving it.
 *
 * Args:
 *   token     : The color or ramp step picked.
 *   swatch    : The swatch a repaint reaches.
 *   clipboard : What the button copies through and whether it has copied.
 */
function faced(token: palette.PaletteName, swatch: Ref<HTMLElement | undefined>, clipboard: UseClipboardReturn<false>): VNode {
  const hex   = palette.PALETTE[token]
  const parts = PARTS()
  return (
    <div class={parts.face()}>
      <div
        class={parts.swatch()}
        data-swatch=''
        ref={swatch}
        style={{ backgroundColor: palette.swatch(token), color: palette.swatch(palette.INKS[token]) }}
      >
        {crossed('step', RUNGS[token]?.name ?? 'base')}
        {crossed('hex', hex)}
      </div>
      <div class={parts.body()}>
        <div class={parts.head()}>
          {crossed('name', palette.NAMES[token])}
          <button
            class='tm-button tm-button-compact flex-none'
            data-copy=''
            onClick={() => { void clipboard.copy(palette.EXPRESSIONS[token] ?? hex) }}
            type='button'
          >
            {clipboard.copied.value ? 'Copied' : 'Copy CSS'}
          </button>
        </div>
        {crossed('says', palette.RECIPES[token])}
        <div class={parts.meters()}>
          {palette.SCHEMES.map(scheme => (
            <Meter key={scheme} label={`On ${scheme}`} ratio={onPage(hex, scheme)} thresholds={palette.CONTRASTS} />
          ))}
        </div>
      </div>
    </div>
  )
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
const said = (token: palette.PaletteName): VNode => (
  <div class={PARTS().note()} key={token}>
    {palette.USES[token].length > 0
      ? [
        <span class='tm-caps text-quiet'>Set in</span>,
        ...palette.USES[token].map(use => <span class={PARTS().use()}>{use}</span>)
      ]
      : [<span class='text-quiet'>No role, mark, or series takes it.</span>]}
  </div>
)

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
      return (
        <div class='tm-card' data-card=''>
          {faced(token, swatch, clipboard)}
          <Stack shown={token}>{{ default: () => TOKENS.map(said) }}</Stack>
          {bar({ knot: knot, still: still.value, track: track, width: Math.round(width.value) }, token, colorOf(token))}
        </div>
      )
    }
  }
})
