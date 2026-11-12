import { WORDS }                       from '@tidemark/kit/chrome'
import { type VNode, defineComponent } from 'vue'

import type { Traced }            from '../../../lib/shared/findings/gauges.ts'
import * as found                 from '../../../lib/shared/findings/traces.ts'
import * as drawn                 from './figure.tsx'
import { type Family, useFamily } from './page.ts'
import { PHASE }                  from './phases.ts'
import { StaffLoupe }             from './staff.tsx'
import { telescopeOf }            from './telescope.tsx'

/**
 * Sets the readout of the pass shown at its gauge, the residual, then the
 * gauge's name, then the day and the pass on lines of their own, each fading
 * to the next pass's once the parts beneath it have settled.
 */
function passReadout(family: Family): VNode {
  const trace = family.trace.value
  const lines = [family.shown.value.name, `${found.dayOf(trace)}, pass ${trace.pass}`]
  return drawn.stacked(
    family,
    <drawn.Swap class='font-title text-32/normal text-ink' delay={PHASE.lens3}
      text={found.centimeters(trace.residual, { signed: true })} wide={8} />,
    lines.map(line => (
      <drawn.Swap class='font-text text-15/normal text-quiet' delay={PHASE.lens3} text={line} />
    ))
  )
}

/**
 * Lists every pass at the gauge `one` as a table, oldest first.
 */
export const passesTable = (one: Traced): VNode[] => drawn.tableOf(
  ['Day', 'Pass', 'Way', 'SWOT', 'Gauge', 'SWOT - Gauge', 'Screen'],
  one.passes.map(trace => [
    found.dayOf(trace),
    found.keyOf(trace),
    trace.northbound ? 'North' : 'South',
    ...[trace.height, trace.level, trace.residual].map(value => found.centimeters(value, { signed: true })),
    trace.screened ? 'Set aside' : 'Kept'
  ])
)

/**
 * Where one pass's number comes from at the gauge the page's filter picks,
 * the gauge's staff with a loupe on where the pass stood in the tide beside
 * the pass's trace as a telescope from the ellipsoid to its residual, every
 * part settling on a newly picked pass in sequence, over every pass at the
 * gauge folded shut as a table.
 */
export const PassTelescope = defineComponent({
  name  : 'PassTelescope',
  slots : WORDS,

  setup(_, { slots }) {
    const family = useFamily()
    return () => (
      <div>
        {slots.default?.()}
        {drawn.figureOf(family, 'pass', [
          drawn.head(family, passReadout(family)),
          drawn.pair(family, [
            drawn.cardOf(
              'Where in the tide, magnified',
              'cm',
              <StaffLoupe family={family} width={family.half.value} />
            ),
            drawn.cardOf(
              'Ellipsoid to residual',
              'm → cm',
              telescopeOf(family.shown.value, family.trace.value, family.half.value)
            )
          ])
        ], () => passesTable(family.shown.value))}
      </div>
    )
  }
})
