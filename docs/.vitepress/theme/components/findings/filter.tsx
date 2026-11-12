import type { Named }                                           from '@tidemark/kit/chrome'
import { Filter }                                               from '@tidemark/kit/controls'
import { type PropType, type VNode, computed, defineComponent } from 'vue'

import * as found                                      from '../../../lib/shared/findings/traces.ts'
import { mapOf, resetOf, useCard }                     from './card.tsx'
import { capsWidth, usePort, wholeWidth }              from './key.tsx'
import { CompactMonth, passWord }                      from './month.tsx'
import { HOMED, STATION, home, useAddress, useFamily } from './page.ts'
import { type Roster, TRACING, gaugeMark }             from './plate.tsx'

/**
 * The offsets page's filter, set in the head of each figure on the page:
 * the port the gauge and the pass meet at beside the gauge's name over the
 * pass's day, which opens a card of the gauges on the coast over a month of
 * the gauge's passes. Every figure's filter binds the one pick the page
 * holds, so each pick moves every figure and is written to the page's
 * address.
 */
export const PageFilter = defineComponent({
  name : 'PageFilter',

  setup() {
    useAddress()
    const family = useFamily()
    const card   = useCard()
    const port   = usePort(family, card.narrow)
    const aside  = { $stable: true, aside: () => passWord(family) }
    return (): VNode => {
      const [name, trace] = [family.shown.value.name, family.trace.value]
      return (
        <Filter detail={found.dayOf(trace)} label={`Filter: change the gauge or pass, now ${found.passNamed(trace)}`}
          narrow={card.narrow.value} pad={card.pad.value} room={wholeWidth(name)} title={name}
          width={card.inner.value}>
          {{
            default: () => (
              <div class='grid gap-12'>
                {mapOf(TRACING, STATION.value, card.inner.value, (station: string) => { STATION.value = station })}
                <section aria-label='Pass'>
                  <CompactMonth family={family} width={card.inner.value}>{aside}</CompactMonth>
                </section>
              </div>
            ),
            foot  : () => resetOf(HOMED.value, 'Reset gauge and pass', home),
            glyph : () => port.value
          }}
        </Filter>
      )
    }
  }
})

/**
 * A figure's gauge filter over every gauge `roster` holds, set in the
 * figure's head: the picked gauge's mark beside its name over the detail
 * `detailOf` writes for it, which opens a card of the gauges on the coast,
 * beside the figure's key of `marks`. Its words take the room the widest
 * name and the widest detail of any gauge in `roster` need, so a pick moves
 * nothing beside them. It writes a new pick back as `update:picked`, and
 * its reset sets the gauge back on `home`.
 */
export const GaugeFilter = defineComponent({
  emits : { 'update:picked': (station: string) => station.length > 0 },
  name  : 'GaugeFilter',

  props: {
    detailOf : { required: true, type: Function as PropType<(station: string) => string> },
    home     : { required: true, type: String },
    marks    : { default: () => [], type: Array as PropType<readonly Named[]> },
    picked   : { required: true, type: String },
    roster   : { required: true, type: Object as PropType<Roster> }
  },

  setup(props, { emit }) {
    const card   = useCard()
    const pick   = (station: string): void => { emit('update:picked', station) }
    const gauge  = computed(() => props.roster.gauges.find(one => one.station === props.picked)!)
    const room   = computed(() => Math.max(...props.roster.gauges.flatMap(one =>
      [wholeWidth(one.name), capsWidth(props.detailOf(one.station))])))
    return (): VNode => (
      <Filter detail={props.detailOf(props.picked)} label='Filter: change the gauge' marks={props.marks}
        narrow={card.narrow.value} pad={card.pad.value} room={room.value} title={gauge.value.name}
        width={card.inner.value}>
        {{
          default : () => mapOf(props.roster, props.picked, card.inner.value, pick),
          foot    : () => resetOf(props.picked === props.home, 'Reset gauge', () => { pick(props.home) }),
          glyph   : () => (
            <svg aria-hidden='true' class='ml-8 shrink-0' height='20' viewBox='-10 -10 20 20' width='20'>
              {gaugeMark(gauge.value.anchor, 6)}
            </svg>
          )
        }}
      </Filter>
    )
  }
})
