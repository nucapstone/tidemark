import { flag }            from '@tidemark/kit/drawing'
import { tv }              from 'tailwind-variants/lite'
import type { Ref, VNode } from 'vue'

import * as palette from '../../../../lib/shared/identity/palette.ts'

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
 * The parts of the bar beneath the card, which sets the color or ramp step
 * picked between black and white: a rule from black through the picked color
 * to white, ticked at the color and at each of its ramp steps, the color
 * itself ringed rather than filled, and knotted at the one picked, where the
 * rule's middle, the knot, and the ticks each glide to a newly picked one, all
 * jumping there once the page lays the bar out anew.
 */
const PARTS = tv({
  slots: {
    bar   : 'tm-card-well grid gap-6 px-14 pt-12 pb-10',
    ends  : 'flex justify-between leading-16 text-quiet',
    knot  : 'absolute top-0 left-0 z-2 -mt-9 -ml-9 size-18 translate-x-along translate-y-6 rounded-pill shadow-knotted',
    rule  : 'absolute inset-0 rounded-pill shadow-groove ramped',
    tick  : 'absolute top-0 left-0 z-1 translate-x-along translate-y-17 rounded-pill',
    track : 'relative mb-8 h-12'
  },

  variants: {
    gone : { true: { tick: 'opacity-0' } },
    root : { false: { tick: '-mt-2 -ml-2 size-4 bg-quiet' }, true: { tick: '-mt-3 -ml-3 size-6 text-quiet shadow-rim' } },

    still: {
      false : { knot: 'motion-safe:transition-transform motion-safe:duration-settle', tick: 'motion-safe:transition-all motion-safe:duration-settle' },
      true  : {}
    }
  }
})

/**
 * The most colors any one ladder holds, a declared color beside its ramp steps,
 * which is how many ticks the bar keeps.
 */
const TICKS = Math.max(...Object.values(palette.LADDERS).map(ladder => ladder.length))
/**
 * Where a color or a ramp step stands along a bar `width` wide, in whole
 * pixels.
 */
const along = (token: palette.PaletteName, width: number): Record<string, string> =>
  ({ '--tm-along': `${Math.round(palette.ALONG[token] / 100 * width)}px` })

/**
 * The bar beneath the card, a rule from black through the picked color to
 * white, ticked at the color and at each of its ramp steps and knotted at the
 * one picked, where the rule's middle, the knot, and the ticks each glide to a
 * newly picked color or ramp step.
 */
export function bar(barred: Barred, token: palette.PaletteName, color: palette.DeclaredName): VNode {
  const parts = PARTS({ still: barred.still })
  return (
    <div class={parts.bar()} data-still={flag(barred.still)}>
      <div class={parts.track()} ref={barred.track}>
        <i class={parts.rule()} data-rule='' style={{ '--tm-middle': palette.swatch(color) }} />
        {ticks(color, barred.width, barred.still)}
        <i
          class={parts.knot()}
          data-knot=''
          ref={barred.knot}
          style={{ ...along(token, barred.width), backgroundColor: palette.swatch(token) }}
        />
      </div>
      <div class={parts.ends()}>
        <span class='tm-caps'>Black</span>
        <span class='tm-caps'>White</span>
      </div>
    </div>
  )
}

/**
 * A tick for a color and for each of its ramp steps, the color itself ringed
 * rather than filled, where every tick past the end of its ladder fades out at
 * the last one, so the ticks glide from one color's ladder to another's.
 */
function ticks(color: palette.DeclaredName, width: number, still: boolean): VNode[] {
  const ladder = palette.LADDERS[color]
  return Array.from({ length: TICKS }, (_, slot) => (
    <i
      class={PARTS({ gone: !ladder[slot], root: ladder[slot] === color, still }).tick()}
      data-gone={flag(!ladder[slot])}
      data-root={flag(ladder[slot] === color)}
      data-tick=''
      key={slot}
      style={along(ladder[Math.min(slot, ladder.length - 1)]!, width)}
    />
  ))
}
