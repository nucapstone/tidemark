import { drawn, markKey } from '@tidemark/kit/chrome'
import { type PropType, type VNode, defineComponent } from 'vue'

import { of }                  from '../../../../lib/shared/drawing/paint.ts'
import type { Layout }         from '../../../../lib/shared/front/cycle/layout.ts'
import type { Live, Standing } from '../../../../lib/shared/front/cycle/live.ts'
import { KEY }                 from '../../../../lib/shared/front/cycle/marks.ts'
import type { Network }        from '../../../../lib/shared/front/cycle/network.ts'
import type { Named }          from '../../../../lib/shared/front/cycle/plate.ts'
import { declared }            from '../../../../lib/shared/identity/palette.ts'
import { SCHEDULE }            from '../../../../lib/shared/schedule/schemas.ts'

/**
 * The key in the plate's lower right corner, over open water, on the plate's
 * own ground, so a pass's half swaths run beneath it, naming each mark the plate
 * draws in the hue its row is inked in.
 */
export const PlateKey = defineComponent({
  name: 'PlateKey',

  setup: () => (): VNode => markKey('right-6.4 bottom-6.4 rounded-8 bg-sheer', KEY.map(one => ({
    ink  : declared(one.inked.ink),
    mark : drawn(one.mark),
    name : one.name,
    word : declared(one.inked.word)
  })))
})

/**
 * A mark in the class `target` that the keyboard's focus stops at over each
 * place, from west to east, named for the place it stands over, which draws
 * nothing of its own, since the plate seats the place it holds.
 */
export const Targets = defineComponent({
  name: 'PlateTargets',

  props: {
    layout  : { required: true, type: Object as PropType<Layout> },
    network : { required: true, type: Object as PropType<Network> },
    target  : { required: true, type: String }
  },

  setup: props => (): VNode => (
    <g>
      {props.network.eastward.map(place => {
        const [cx, cy] = props.network.plate.written(place)
        return (
          <circle
            aria-label={place.name}
            class={props.target}
            cx={cx}
            cy={cy}
            data-station={place.station}
            key={place.station}
            r={SCHEDULE.ring.reach * props.layout.unit}
            role='button'
            tabindex={0}
          />
        )
      })}
    </g>
  )
})

/**
 * The plate's light at the moment `live` holds, each pass's marks kept from
 * frame to frame under the gradients and the masks that stand still.
 */
export const lightOf = (live: Live, names: Named, { light, sea }: Standing): VNode => {
  const passes = live.shone(names)
  const risen  = live.risen
  return (
    <g class={of('cycle-swath')}>
      <defs innerHTML={light} />
      <defs>
        {passes.flatMap(({ number, rise }) => rise ? [<linearGradient {...rise} innerHTML={risen} key={number} />] : [])}
      </defs>
      <g class={of('cycle-glow')} mask={sea}>
        {passes.map(({ group, number, path }) => <g {...group} key={number}><path {...path} /></g>)}
      </g>
    </g>
  )
}
