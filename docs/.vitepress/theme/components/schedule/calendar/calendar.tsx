import { WORDS, everyValue } from '@tidemark/kit/chrome'
import { Menu }              from '@tidemark/kit/controls'
import { tv }                from 'tailwind-variants/lite'
import { defineComponent }   from 'vue'

import { offered }    from '../common/places.ts'
import { Reading }    from './reading.ts'
import { SwathSpots } from './spots.tsx'
import { SpanStrip }  from './strip.tsx'
import { weeksOf }    from './weeks.tsx'

/**
 * The parts of the calendar's frame, which sets the chip naming the gauge
 * beside how often a pass looks at it over the weeks, then a note on the days
 * that fade, the strip of the whole span, and a well that tells of whatever a
 * reader reaches for, the chip taking the whole head once the calendar
 * narrows.
 */
const PARTS = tv({
  slots: {
    frame : 'rounded-8 border border-rule bg-raised',
    head  : 'flex flex-wrap items-center gap-x-12 gap-y-8 px-14 py-12',
    menu  : 'min-w-0 basis-schedule-chip @max-600:basis-full',
    note  : 'tm-caps px-14 pb-6 text-right text-8.96 text-quiet',
    stat  : 'tm-caps text-quiet',
    well  : 'tm-card-well mt-8 min-h-73 px-14 pt-12 pb-13 text-14.4/1.6 text-quiet @max-480:min-h-121'
  }
})()

/**
 * The calendar of a gauge's looks, nine weeks at a time, over a strip of the
 * whole span and a well that tells of whatever a reader reaches for, above
 * the axis across the swath each pass near the gauge takes. A circle stands on
 * each day a pass came over the gauge, dashed where the fetched passes lack
 * the look that was due, and alternate cycles take a tint. The region's table
 * stands folded shut beneath the widget.
 */
export const Calendar = defineComponent({
  name  : 'Calendar',
  slots : WORDS,

  setup(_, { slots }) {
    const groups  = offered(true)
    const reading = new Reading()
    return () => {
      const place = reading.place.value
      const count = place.numbers.length
      const often = `${count} ${count === 1 ? 'look' : 'looks'} every 21 days`
      return (
        <div class='@container'>
          <div class={PARTS.frame()}>
            <div class={PARTS.head()}>
              <Menu
                class={PARTS.menu()}
                groups={groups}
                label='pick another gauge'
                onUpdate:picked={reading.pick}
                picked={place.station}
              />
              <span class={PARTS.stat()} data-stat=''>{often}</span>
            </div>
            {weeksOf(reading)}
            <div class={PARTS.note()} data-note='' style={{ visibility: reading.faded.value ? 'visible' : 'hidden' }}>
              Faded days fall before the first look due or after the last
            </div>
            <SpanStrip
              from={reading.from.value}
              looks={place.looks}
              onReach={reading.reach}
              onUpdate:from={reading.slide}
            />
            <div aria-live='polite' class={PARTS.well()} data-well=''>{reading.said.value}</div>
            <SwathSpots
              lit={reading.lit.value}
              onLight={reading.light}
              onPress={reading.press}
              pinned={reading.pinned.value}
              sides={place.sides}
            />
          </div>
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})
