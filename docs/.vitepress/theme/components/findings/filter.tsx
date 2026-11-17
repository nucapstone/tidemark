import { WORDS }                                                     from '@tidemark/kit/chrome'
import { Filter }                                                    from '@tidemark/kit/controls'
import { type PropType, type VNode, computed, defineComponent, ref } from 'vue'

import * as gauges                                            from '../../../lib/shared/findings/gauges.ts'
import * as found                                             from '../../../lib/shared/findings/traces.ts'
import { mapOf, resetOf, useCard }                            from './card.tsx'
import { capsWidth, ticksOf, useFlight, usePort, useReading } from './key.tsx'
import { CompactMonth, passWord }                             from './month.tsx'
import { FILTER_KEY, HOMED, home, useAddress, useFamily }     from './page.ts'
import { type Roster, TRACING, gaugeMark }                    from './plate.tsx'

/**
 * Whether the gauge `station` pairs on a pass.
 */
const pairs = (station: string): boolean => gauges.TRACED.some(one => one.station === station)

/**
 * The words under a gauge's name on the key, the day of the pass `trace`
 * where the gauge `station` pairs on one.
 */
const detailOf = (station: string, trace: Pick<found.Trace, 'time'>): string => pairs(station) ? found.dayOf(trace) : 'No pass pairs'

/**
 * A Findings page's filter, a key fixed at the window's foot where the page's
 * dock seats it, which the card a mark of a figure opens rises out of: the
 * port the gauge and the pass meet at beside the gauge's name over the
 * pass's day, which opens a card of the gauges `roster` holds on the coast
 * over a month of the gauge's passes. It binds the one pick every Findings
 * figure follows, so each pick moves every figure and is written to the
 * page's address, and a gauge `roster` holds that pairs on no pass stands
 * as its mark beside its name, over no month. Its words take the room the
 * widest detail of any gauge in `roster` needs, a longer name cut short there
 * and read whole on the card's map, so a pick moves nothing beside them. The
 * words given stand before the key.
 */
export const PageFilter = defineComponent({
  name  : 'PageFilter',
  slots : WORDS,

  props: {
    roster: { default: () => TRACING, type: Object as PropType<Roster> }
  },

  setup(props, { slots }) {
    useAddress(props.roster.gauges.map(one => one.station))
    const family  = useFamily()
    const card    = useCard()
    const port    = usePort(family, card.narrow)
    const aside   = { $stable: true, aside: () => passWord(family) }
    const gauge   = computed(() => props.roster.gauges.find(one => one.station === family.station.value))
    const paired  = computed(() => pairs(family.station.value))
    const room    = computed(() => Math.max(...props.roster.gauges.map(one => capsWidth(detailOf(one.station, found.OPENS)))))
    const root    = ref<HTMLElement>()
    const reading = useReading()
    const flight  = useFlight(() => root.value?.querySelector('[data-filter="key"] svg'))
    return (): VNode => {
      const [name, trace] = [gauge.value?.name ?? family.shown.value.name, family.trace.value]
      return (
        <div class='contents' ref={root}>
          {slots.default?.()}
          <Filter corner detail={detailOf(family.station.value, trace)}
            label={`Filter: change the gauge or pass, now ${paired.value ? found.passNamed(trace) : name}`}
            lit={flight.lit.value} narrow={card.narrow.value} pad={card.pad.value} ref={FILTER_KEY} room={room.value}
            style={family.dock.key.value} title={name} width={card.inner.value}>
            {{
              default: () => (
                <div class='grid gap-12'>
                  {mapOf(props.roster, family.station, card.inner.value)}
                  {paired.value
                    ? (
                      <section aria-label='Pass'>
                        <CompactMonth family={family} width={card.inner.value}>{aside}</CompactMonth>
                      </section>
                    )
                    : null}
                </div>
              ),
              foot  : () => resetOf(HOMED.value, 'Reset gauge and pass', home),
              glyph : () => paired.value
                ? port.value
                : (
                  <svg aria-hidden='true' class='ml-8 shrink-0' height='20' viewBox='-10 -10 20 20' width='20'>
                    {gaugeMark(gauge.value?.anchor ?? false, 6)}
                  </svg>
                ),
              over: reading.count.value > 0 ? () => ticksOf(reading.count.value, reading.on.value) : undefined
            }}
          </Filter>
          {flight.drawn()}
        </div>
      )
    }
  }
})
