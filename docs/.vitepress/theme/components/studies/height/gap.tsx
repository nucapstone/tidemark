import { Grip }                     from '@tidemark/kit/controls'
import * as svg                     from '@tidemark/kit/drawing'
import { useSettled }               from '@tidemark/kit/motion'
import { type ComputedRef, type Ref, type VNode, computed, ref } from 'vue'

import { LOOK, inDrawing } from '../../../shared/drawn.tsx'
import { bracket }         from './bracket.tsx'
import { tideAt, wander }  from './record.ts'
import { RODRIGUES, STEPS } from './swept.ts'

/**
 * How many radians of tide the record holds, about three and a half tides, and
 * how many passes the satellite lands on it, both a sketch.
 */
const TURNS  = 22
const LANDED = 9
/**
 * Pixels per millimeter of the gap. The gap is drawn far larger against the tide
 * than it stands in life, which the line on the face says.
 */
export const PER_MM = 0.5

/**
 * The line on the drawing's face.
 */
export const LIFE = 'The tide and the passes are illustrative, not measured, and the gap is drawn far larger against the tide than it is in life. It starts at the 43 mm of Rodrigues and runs over the 12 to 104 mm the method found at ten gauges in one altimetry product.'

export interface Frame {
  left   : number
  right  : number
  middle : number
  swing  : number
}

export interface Landing {
  x     : number
  water : number
  gauge : number
}

/** The classes that fade a mark in or out as `visible` turns. */
export const fade = (visible: boolean): string[] => ['duration-settle ease-glide motion-safe:transition-opacity', visible ? 'opacity-100' : 'opacity-0']

/**
 * One record and its passes: the water at each place, where the gauge puts it
 * once its height on record is off by `error` millimeters, and the passes,
 * which land on the water itself with a small wander of their own.
 */
export function useGap(frame: () => Frame, drawing: Ref<SVGSVGElement | undefined>): {
  error   : Ref<number>
  shown   : ComputedRef<number>
  grip    : Grip
  waterAt : (share: number) => number
  line    : ComputedRef<string>
  passes  : ComputedRef<Landing[]>
} {
  const error   = ref<number>(RODRIGUES)
  const grip    = new Grip(error, {
    fromPointer : event => {
      const [x, y] = inDrawing(drawing.value, event)
      const { left, right } = frame()
      return (waterAt(svg.clamp((x - left) / (right - left))) - y) / PER_MM
    },
    label     : 'How far the gauge reads high, from its height on record',
    max       : STEPS[1],
    min       : 0,
    step      : 1,
    valueText : value => `The gauge reads ${Math.round(value)} millimeters high`
  })
  const shown   = useSettled(error, () => !grip.dragging.value)
  const waterAt = (share: number): number => {
    const { middle, swing } = frame()
    return middle - tideAt(share * TURNS) * swing
  }
  const place   = (share: number): number => svg.lerp(frame().left, frame().right, share)
  const line    = computed(() => svg.trail(svg.range(0, 240, 1).map(index => {
    const share = index / 240
    return [place(share), waterAt(share) - shown.value * PER_MM] as const
  })))
  const passes  = computed(() => svg.range(0, LANDED - 1, 1).map(index => {
    const share = (index + 0.5) / LANDED
    const water = waterAt(share) + wander(index) * 2.5
    return { gauge: waterAt(share) - shown.value * PER_MM, water, x: place(share) }
  }))
  return { error, grip, line, passes, shown, waterAt }
}

/**
 * The gauge's record as a line a reader can take anywhere along, with a wide
 * clear stroke under it for the pointer.
 */
export const recordLine = (grip: Grip, d: string): VNode[] => [
  <path class='fill-none stroke-celadon-shown stroke-2.5' d={d} stroke-linecap='round' />,
  <path {...grip.track} class='cursor-grab fill-none stroke-transparent active:cursor-grabbing' d={d} stroke-width={28} />
]

/**
 * The passes on the water, each joined to the record above it by the gap, and
 * the fifth pass's gap sized in millimeters, all fading together while `on`
 * reads false.
 */
export const passMarks = (passes: Landing[], on: boolean, error: number): VNode => {
  const at = passes[4]!
  return (
    <g class={fade(on)}>
      {passes.map(pass => <path class='pen-ube-shown stroke-2' d={svg.plumb(pass.x, pass.gauge, pass.water)} />)}
      {passes.map(pass => <circle class='fill-apricot-shown stroke-raised stroke-1.5' cx={pass.x} cy={pass.water} r={5} />)}
      {bracket(at.x + 14, at.gauge, at.water, error >= 6 ? `${Math.round(error)} mm` : '')}
    </g>
  )
}

/**
 * The two names the drawing reads its marks by, the gauge's line and the
 * satellite's dot, in a band across the top, the second set `gap` along from
 * the first, or beneath it where `gap` is nothing.
 */
export const legend = (left: number, y: number, on: boolean, gap: number): VNode => {
  const [x, down] = gap ? [left + gap, y] : [left, y + 20]
  return (
    <g class='pointer-events-none'>
      <path class='pen-celadon-shown stroke-2.5' d={svg.level(y - 4, left, left + 22)} stroke-linecap='round' />
      <text class={[LOOK.named(), 'fill-celadon-text']} x={left + 30} y={y}>The gauge’s record</text>
      <g class={fade(on)}>
        <circle class='fill-apricot-shown' cx={x + 11} cy={down - 4} r={5} />
        <text class={[LOOK.named(), 'fill-apricot-text']} x={x + 30} y={down}>The satellite</text>
      </g>
    </g>
  )
}

/**
 * The press that takes the satellite away and brings it back.
 */
export const satellitePress = (on: Ref<boolean>): VNode => (
  <button aria-pressed={on.value} class={[LOOK.press(), 'shrink-0 whitespace-nowrap']} onClick={() => { on.value = !on.value }} type='button'>
    {on.value ? 'Hide the satellite' : 'Bring in the satellite'}
  </button>
)
