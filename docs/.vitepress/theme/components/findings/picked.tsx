import type { Choice }              from '@tidemark/kit/controls'
import { tv }                       from 'tailwind-variants/lite'
import type { FunctionalComponent } from 'vue'

import { centimeters, figure } from '../../../lib/shared/common/lengths.ts'
import * as predicted          from '../../../lib/shared/findings/predicted.ts'
import { townOf }              from '../../../lib/shared/findings/route.ts'
import { MODES, type Mode }    from './clock.ts'
import type { Reading }        from './reading.ts'
import { CHIP }                from './tidal.tsx'

/**
 * The mark each of a clock's two states sets before its word.
 */
const GLYPHS: Readonly<Record<Mode, string>> = { Hold: 'M3 2h2v8H3zM7 2h2v8H7z', Play: 'M3 1.5 10 6 3 10.5z' }
/**
 * The parts of the words about the station picked.
 */
const PARTS = tv({
  slots: {
    facts   : 'flex flex-wrap items-center gap-x-8 gap-y-4',
    glyph   : 'size-10 fill-current',
    heading : 'grid min-w-0 justify-items-start gap-6',
    modes   : 'flex flex-wrap gap-6',
    press   : 'group relative inline-flex min-h-28 cursor-pointer items-center gap-6 rounded-pill border '
            + 'border-rule bg-page py-2 pr-12 pl-9 caps leading-1.5 text-quiet hover:border-link '
            + 'data-focus-visible:focus-ring motion-safe:transition-colors motion-safe:duration-hover '
            + 'motion-safe:ease-glide on:border-link on:ground-link/12 on:text-link',
    readout : 'm-0 min-h-48 border-t border-rule pt-8 text-13/1.5 text-pretty text-quiet tabular-nums',
    town    : 'font-title text-21 leading-1.25 text-ink'
  }
})()

/**
 * The station picked, its name over its range and its largest miss.
 */
export const Heading: FunctionalComponent<{ station: string }> = ({ station }) => {
  const { most, range } = predicted.MONTHS[station]!
  return (
    <div class={PARTS.heading()}>
      <span class={PARTS.town()}>{station}</span>
      <span class={PARTS.facts()}>
        <span class='caps text-quiet tabular-nums'>{`${figure(range / 100)} m range`}</span>
        <span class={CHIP({ tone: 'ink' })}>{`Largest miss ±${figure(most)} mm`}</span>
      </span>
    </div>
  )
}

/**
 * A clock's two states as a pair of chips.
 */
export const Motion: FunctionalComponent<{ modes: Choice<Mode> }> = ({ modes }) => (
  <div {...modes.group} aria-label='Motion' class={PARTS.modes()}>
    {MODES.map(mode => (
      <label {...modes.option(mode)} class={PARTS.press()}>
        {modes.radio(mode)}
        <svg aria-hidden='true' class={PARTS.glyph()} viewBox='0 0 12 12'><path d={GLYPHS[mode]} /></svg>
        {mode}
      </label>
    ))}
  </div>
)

/**
 * The line a clock's hour reads out, the tide at the pen and how far it stands
 * from NOAA's, announced once the clock holds.
 */
export const Readout: FunctionalComponent<{ reading: Reading }> = ({ reading: { clock, station } }) => {
  const [hour, name] = [clock.hour.value, station.value]
  const miss         = predicted.missAt(hour, name)
  return (
    <p aria-live={clock.mode.value === 'Hold' ? 'polite' : 'off'} class={PARTS.readout()} data-part='readout'>
      {`${predicted.clockOf(hour)} at ${townOf(name)}: the fit’s tide stands at `
        + `${centimeters(predicted.tideAt(hour, name))}, ${figure(Math.abs(miss))} mm `
        + `${miss >= 0 ? 'above' : 'below'} NOAA’s. The blocks at the pen are the five waves, each in its `
        + 'dial’s hue, stacked to the tide. Drag the paper to turn the clock back or on.'}
    </p>
  )
}
