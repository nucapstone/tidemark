import { Reach } from '@tidemark/kit/chrome'
import { fixed, xy } from '@tidemark/kit/drawing'
import { useSettled } from '@tidemark/kit/motion'
import { type ComputedRef, type Ref, type VNode, computed, ref, shallowRef } from 'vue'

import { PLATE as RING } from '../../../../lib/shared/schedule/ring.ts'
import { BUSIEST, BY_NUMBER, COVERED, type Covered, OPENING, type Seat } from '../../../../lib/shared/schedule/swath.ts'
import { PLATE } from '../common/plate.tsx'
import { PINS, TRACKS, boxOf } from './plan.ts'
import type { Shape } from './settings.tsx'

/**
 * The plan of the coast from above: the pass held and the gauges it covers,
 * every covering track pressable, the gauge a reader points at, the sizes of
 * the known shape, and the box the plan frames the pass in, eased from one
 * pass to the next.
 */
export interface Coast {
  framed  : ComputedRef<[number, number, number, number]>
  number  : Ref<number>
  pass    : ComputedRef<Covered>
  picture : ComputedRef<number>
  reached : Reach<Seat | null>
  shape   : Shape
}

/**
 * Holds the plan `across` wide and `tall` high, opening on the pass most
 * gauges share, the gauges framed in what the controls covering its `foot`
 * leave showing.
 */
export function useCoast(across: ComputedRef<number>, { foot, tall }: { foot: ComputedRef<number>, tall: ComputedRef<number> }): Coast {
  const number = ref(BUSIEST)
  const framed = useSettled((): [number, number, number, number] => {
    const shown = tall.value - foot.value
    const [x, y, wide, down] = boxOf(number.value, across.value / shown)
    return [x, y, wide, down * tall.value / shown]
  })
  const shape = { curve: ref(OPENING.curve), left: ref(OPENING.left), right: ref(OPENING.right), tilt: ref(OPENING.tilt) }
  return { framed, number, pass: computed(() => BY_NUMBER.get(number.value)!), picture: tall, reached: new Reach<Seat | null>(shallowRef(null)), shape }
}

/**
 * The plan itself, `wide` across, with the strips `painted` draws at the
 * plan's zoom beneath the shore, the tracks, and the gauges.
 */
export function coastOf(coast: Coast, wide: number, painted: (zoom: number) => VNode[]): VNode {
  const { framed, number, pass, picture, reached } = coast
  const zoom = wide / framed.value[2]
  const box  = framed.value.map(side => fixed(side, 2))
  return (
    <div class={PLATE.frame()}>
      <svg aria-label={`The swath of pass ${number.value} over the coast, tinted by the known shape`} class={['tr', PLATE.drawing()]} height={picture.value} role='img' viewBox={box.join(' ')} width={wide}>
        <rect class='fill-sunken' height={box[3]} width={box[2]} x={box[0]} y={box[1]} />
        {painted(zoom)}
        <path class='tr-land stroke-none' d={RING.shore} />
        <path class='pen-muted-shown' d={RING.shore} stroke-width={fixed(0.6 / zoom, 3)} />
        {COVERED.map(one => (
          <g class='group/track cursor-pointer' data-track={one.number} onClick={() => { number.value = one.number }}>
            <path d={TRACKS.get(one.number)!} fill='none' pointer-events='stroke' stroke='transparent' stroke-width={fixed(16 / zoom, 3)} />
            <path class={one.number === number.value ? 'pen-ink' : 'pen-muted-shown dash-dotted group-hover/track:stroke-ink'} d={TRACKS.get(one.number)!} stroke-width={fixed((one.number === number.value ? 2 : 1) / zoom, 3)} />
          </g>
        ))}
        {pass.value.seats.map(seat => {
          return (
            <g
              class='cursor-pointer'
              data-seat=''
              onPointerenter={() => { reached.hold(seat) }}
              onPointerleave={reached.release}
              transform={`translate(${xy(RING.place(seat.place))}) scale(${fixed(1 / zoom, 3)})`}
            >
              <circle fill='none' pointer-events='all' r={11} />
              <g innerHTML={PINS.get(seat.place.station)!} />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/**
 * The line on the drawing's face.
 */
export const REAL = 'The coast, tracks, and gauges are real, and the shape’s sizes illustrative, not measured.'
