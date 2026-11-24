import * as svg                            from '@tidemark/kit/drawing'
import { max }                             from 'd3-array'
import { tv }                              from 'tailwind-variants/lite'
import type { FunctionalComponent, VNode } from 'vue'

import { figure }       from '../../../lib/shared/common/lengths.ts'
import * as predicted   from '../../../lib/shared/findings/predicted.ts'
import * as tides       from '../../../lib/shared/findings/tides.ts'
import type { Reading } from './reading.ts'
import * as tidal       from './tidal.tsx'

/**
 * The gap between two dials, in pixels.
 */
const GAP = 4
/**
 * The dials' parts, each dial beside its name and its two misses on a desktop
 * and over them on a tablet or a phone.
 */
const PARTS = tv({
  slots: {
    dial   : 'm-0 grid cursor-pointer rounded-8 whitespace-nowrap focus-visible:focus-ring '
           + 'motion-safe:transition-opacity motion-safe:duration-fade motion-safe:ease-glide',
    face   : 'block shrink-0',
    miss   : 'font-numerals text-11 uppercase tabular-nums',
    misses : '',
    name   : 'font-title text-17 leading-1.25 text-ink',
    row    : 'grid grid-cols-5 gap-4',
    words  : 'grid gap-4'
  },

  variants: {
    tier: {
      desk: {
        dial   : 'grid-flow-col items-center justify-start gap-x-10',
        misses : 'flex flex-wrap gap-4',
        words  : 'justify-items-start'
      },
      phone: {
        dial   : 'justify-items-center gap-6',
        misses : 'grid justify-items-center',
        words  : 'justify-items-center'
      },
      tablet: {
        dial   : 'justify-items-center gap-6',
        misses : 'flex flex-wrap justify-center gap-4',
        words  : 'justify-items-center'
      }
    },

    tone: {
      ink   : { miss: 'text-ink' },
      quiet : { miss: 'text-quiet' }
    }
  }
})
/**
 * How wide a dial each layout sets at most, in pixels.
 */
const SIZES: Readonly<Record<tidal.Tier, number>> = { desk: 60, phone: 48, tablet: 52 }

/**
 * One dial, the fit's hand turning over NOAA's, each as long as its amplitude
 * stands against the station's largest, `most`, on a square-root scale, with
 * the height the fit's hand rises or falls drawn beside it.
 */
function dial(check: tides.Checked, hour: number, most: number, size: number): VNode {
  const middle = [size / 2, size / 2] as const
  const radius = size / 2 - 6
  const tipOf  = (side: predicted.Side): svg.Point => svg.polar(
    middle,
    radius * (0.18 + 0.82 * Math.sqrt(predicted.amplitudeOf(check, side) / most)),
    predicted.turnOf(check, hour, side) - 90
  )
  const [fit, noaa] = [tipOf('fit'), tipOf('noaa')]
  return (
    <svg aria-hidden='true' class={PARTS().face()} height={size} viewBox={`0 0 ${size} ${size}`} width={size}>
      <circle
        class='raised-fill-hue/8 stroke-hue stroke-1'
        cx={middle[0]}
        cy={middle[1]}
        r={size / 2 - 1.5}
      />
      {svg.range(0, 330, 30).map(angle => {
        const [from, to] = [size / 2 - (angle % 90 === 0 ? 6.5 : 4), size / 2 - 1.5]
        const turned     = svg.trail([svg.polar(middle, from, angle), svg.polar(middle, to, angle)])
        return <path class='pen-quiet stroke-1' d={turned} />
      })}
      <path class='pen-hue stroke-1' d={svg.level(fit[1], fit[0], middle[0])} stroke-dasharray='2 2' />
      <path
        class='stroked-hue/45'
        d={svg.plumb(middle[0], middle[1], fit[1])}
        data-part='rise'
        stroke-linecap='round'
        stroke-width={6}
      />
      <path class='stroked-ink/40 stroke-5' d={svg.trail([middle, noaa])} stroke-linecap='round' />
      <path
        class='pen-hue stroke-2.25'
        d={svg.trail([middle, fit])}
        data-part='hand'
        stroke-linecap='round'
      />
      <circle class='pen-ink stroke-1.25' cx={svg.fmt(noaa[0])} cy={svg.fmt(noaa[1])} r={4.5} />
      <circle class='fill-ink' cx={middle[0]} cy={middle[1]} r={2.25} />
    </svg>
  )
}

/**
 * A dial for each constituent at the station picked, over or beside its name
 * and how far the fit's amplitude and timing stand from NOAA's, the one a
 * reader reaches lit and the others faded.
 */
export const Dials: FunctionalComponent<{ reading: Reading, width: number }> = ({ reading, width }) => {
  const { clock, lighting, station, tier } = reading

  const checks = predicted.checksAt(station.value)
  const most   = max(checks, check => check.noaa_amplitude)!
  const parts  = PARTS({ tier: tier.value })
  const across = (width - GAP * (tides.WAVES.length - 1)) / tides.WAVES.length
  const size   = Math.min(SIZES[tier.value], Math.floor(across))
  return (
    <div {...lighting.keyed} class={parts.row()}>
      {checks.map(check => {
        const wave   = check.constituent
        const misses = [
          `${figure(check.amplitude, { signed: true })} mm`,
          `${figure(tides.minutesOf(check.phase, wave), { signed: true })} min`
        ]
        return (
          <figure
            class={[parts.dial(), tidal.fadedBut(lighting.lit.value, wave)]}
            data-entry={wave}
            style={tidal.hued(wave)}
            tabindex={0}
            title={tides.describedOf(wave)}
          >
            {dial(check, clock.hour.value, most, size)}
            <figcaption class={parts.words()}>
              <span class={parts.name()}>{wave}</span>
              <span class={parts.misses()}>
                {misses.map((miss, part) => {
                  const tone = part === 0 ? 'ink' : 'quiet'
                  const look = tier.value === 'phone'
                    ? parts.miss({ tone })
                    : tidal.CHIP({ snug: tier.value === 'tablet', tone })
                  return <span class={look}>{miss}</span>
                })}
              </span>
            </figcaption>
          </figure>
        )
      })}
    </div>
  )
}
