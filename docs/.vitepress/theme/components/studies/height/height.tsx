import * as svg  from '@tidemark/kit/drawing'
import { type VNode, defineComponent, ref } from 'vue'

import { COLUMNS, LOOK, handle, useColumn, useLayout } from '../../../shared/drawn.tsx'
import { LIFE, PER_MM, fade, legend, passMarks, recordLine, satellitePress, useGap } from './gap.tsx'
import { recordGrip } from './piling.ts'

const LAYOUT = {
  narrow : { across: COLUMNS.narrow, down: 362, left: 16, middle: 226, right: 296, swing: 72, gap: 190, pile: 316, sensor: 78, said: 348 },
  wide   : { across: COLUMNS.wide, down: 362, left: 24, middle: 226, right: 628, swing: 80, gap: 220, pile: 656, sensor: 78, said: 348 }
} as const

/**
 * A gauge with the wrong height on record, standing where its record is
 * written, at the record's right end in the water the record ends on, so each
 * of its marks sits by the thing it names: the height on record above the
 * sensor at the top of the piling, and the record's last reading set on the
 * piling above the water at its foot, the two pairs joined by one stroke each.
 * The record then stands off the water by the same gap at every satellite pass.
 */
export const WrongHeight = defineComponent({
  name: 'WrongHeight',

  setup() {
    const { box, narrow } = useColumn()
    const drawing = ref<SVGSVGElement>()
    const layout  = useLayout(LAYOUT, narrow)
    const on      = ref(true)
    const { error, grip, line, passes, shown, waterAt } = useGap(() => layout.value, drawing)
    const tag     = recordGrip(error, () => layout.value.sensor, drawing)

    return (): VNode => {
      const { across, down, gap, left, pile, right, said, sensor } = layout.value
      const record = sensor - shown.value * PER_MM
      const water  = waterAt(1)
      const ends   = water - shown.value * PER_MM
      return (
        <figure class={LOOK.base()} ref={box}>
          <div class={LOOK.plate()}>
            <svg aria-label='A gauge at the end of its record, its height on record above its sensor, and its record reading high above the water by the same amount at its foot and at every satellite pass' class={LOOK.drawing()} ref={drawing} role='group' viewBox={`0 0 ${across} ${down}`}>
              {legend(left, 26, on.value, narrow.value ? 0 : gap)}

              <rect {...svg.formatted({ height: down - water, width: across - right - 8, x: right + 8, y: water })} class='veil-toronto-shown/20 stroke-none' />
              <path class='pen-toronto-shown stroke-1.5' d={svg.level(water, right + 8, across)} />
              <rect class='fill-sunken stroke-rule stroke-1' height={down - sensor + 60} width={10} x={pile - 5} y={sensor - 60} />
              <rect class='fill-ink' height={10} rx={2} width={22} x={pile - 11} y={sensor - 5} />
              <text class={LOOK.label()} text-anchor='end' x={pile - 18} y={sensor + 18}>Sensor</text>

              <path class='pen-ube-shown stroke-2' d={svg.level(record, pile - 14, pile + 14)} />
              <text class={[LOOK.label(), 'fill-ube-text']} text-anchor='end' x={pile - 18} y={svg.fmt(record - 8)}>On record</text>
              {handle(tag, [pile, record], 'stroke-ube-shown', 'down')}

              {recordLine(grip, line.value)}
              <path class='pen-celadon-shown stroke-1.5 dash-dotted' d={svg.level(ends, right + 4, pile - 14)} />
              <path class='pen-celadon-shown stroke-2.5' d={svg.level(ends, pile - 14, pile + 14)} stroke-linecap='round' />
              <path class='pen-ube-shown stroke-2' d={svg.plumb(pile + 16, record, sensor - 5)} />
              <path class={['pen-ube-shown stroke-2', ...fade(on.value)]} d={svg.plumb(pile + 16, ends, water)} />
              {passMarks(passes.value, on.value, shown.value)}
              <text class={[LOOK.label(), ...fade(on.value)]} x={left} y={said}>The same gap at every pass</text>
              <text class={[LOOK.label(), ...fade(!on.value)]} x={left} y={said}>The record alone looks right</text>
            </svg>
          </div>
          <div class={LOOK.row()}>
            {satellitePress(on)}
            <span class='caps text-right text-quiet'>Drag On record</span>
          </div>
          <p class={LOOK.sketch()}>{LIFE}</p>
        </figure>
      )
    }
  }
})
