import { clamp, fixed, lerp, level, xy } from '@tidemark/kit/drawing'
import type { Ref, VNode } from 'vue'

import type { Slot } from '../../../../lib/shared/drawing/paint.ts'
import { declared } from '../../../../lib/shared/identity/declared.ts'
import { INNER, OUTER, type Key, type Setting } from '../../../../lib/shared/schedule/swath.ts'
import type { Coast } from './coast.tsx'
import { STRIPS } from './plan.ts'

/**
 * The sizes the four settings stand at, each a sketch in its own units.
 */
export type Shape = Readonly<Record<Key, Ref<number>>>

/**
 * The most a size reaches either way, in the sketch's own units.
 */
export const REACH = 1

/** The size at which a strip reaches its strongest, as the coast's own tint reads it. */
const WORST = 0.9

/** How strongly a strip shows `size`. */
export const strength = (size: number): number => clamp(Math.sqrt(Math.abs(size) / WORST), 0.1, 0.92)

/** The eased change every strip and every row takes on the site's own timing. */
const EASED = 'fill var(--tm-time-settle) var(--tm-glide), fill-opacity var(--tm-time-settle) var(--tm-glide), opacity var(--tm-time-settle) var(--tm-glide)'

/** How one strip is painted: its fill, how strongly, and whether the water there is lowered. */
export interface Paint {
  fill   : string
  lowers : boolean
  share  : number
}

/**
 * The strips of the held pass, each painted by `paint`, with the hatch laid over
 * the strips where the water is lowered. Every strip keeps its node from one
 * state to the next, so a change of hue or strength eases rather than jumps.
 */
export function strips(coast: Coast, zoom: number, id: string, paint: (km: number) => Paint): VNode[] {
  const pitch = fixed(7 / zoom, 3)
  return [
    <defs>
      <pattern height={pitch} id={id} patternTransform='rotate(45)' patternUnits='userSpaceOnUse' width={pitch}>
        <path class='stroke-raised' d={`M0 0V${pitch}`} stroke-width={fixed(2.2 / zoom, 3)} />
      </pattern>
    </defs>,
    ...STRIPS.get(coast.number.value)!.flatMap(strip => {
      const painted = paint(strip.km)
      return [
        <path d={strip.d} style={{ fill: painted.fill, fillOpacity: fixed(painted.share, 2), transition: EASED }} />,
        <path class={painted.lowers ? 'opacity-100' : 'opacity-0'} d={strip.d} fill={`url(#${id})`} style={{ transition: EASED }} />
      ]
    })
  ]
}

/** The color a slot is painted in, as a fill. */
export const hueOf = (slot: Slot): string => `var(--tr-${slot})`

/**
 * A small picture of the swath's cross-section with `setting` at `value`,
 * centered on `cx` and `cy`, drawn at `size` of the sliders' own.
 */
export function pictureOf(setting: Setting, value: number, cx: number, cy: number, size = 1): VNode {
  const half = (sign: number): string => Array.from({ length: 6 }, (_, at) => {
    const km = sign * lerp(INNER, OUTER, at / 5)
    return `${at ? 'L' : 'M'}${xy([cx + km / OUTER * 18 * size, cy - setting.only(value, km) * 8 * size])}`
  }).join('')
  return (
    <g>
      <path class='pen-rule stroke-1' d={level(cy, cx - 20 * size, cx + 20 * size)} />
      <path class='fill-none stroke-current stroke-2' d={`${half(-1)}${half(1)}`} stroke-linecap='round' stroke-linejoin='round' />
    </g>
  )
}

/**
 * A row that stands back while another is the one shown, faded and drained of
 * its hue, on the site's settle.
 */
export const receded = (back: boolean): Record<string, string> => ({
  filter     : back ? 'grayscale(1)' : 'grayscale(0)',
  opacity    : declared(back ? 'opacity-38' : 'opacity-100'),
  transition : 'filter var(--tm-time-settle) var(--tm-glide), opacity var(--tm-time-settle) var(--tm-glide)'
})
