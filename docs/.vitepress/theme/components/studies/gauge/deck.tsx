import * as svg from '@tidemark/kit/drawing'
import { type Ref, type VNode, ref } from 'vue'

import { useTurning } from '../../../shared/drawn.tsx'
import { speed } from './air.ts'

/**
 * The scene the drawing stands on: one deck, one water, the two instruments,
 * their beams, and the fronts of sound going down one of them.
 */
const DECK  = 34
export const FACE  = 60
export const COLD  = 0
export const WARM  = 40
const FRONTS = [0, 1, 2] as const

export interface Stage {
  across : number
  flare  : number
  foot   : number
  radio  : number
  sound  : number
  water  : number
}

/**
 * Fronts of sound going down the ultrasonic's beam and coming home at the speed
 * the air sets, written straight to their elements frame by frame.
 */
export function useFronts(
  stage : () => Stage,
  air   : () => number,
  inner : () => number,
  plate : Ref<HTMLElement | undefined>
): Ref<SVGEllipseElement | undefined>[] {
  const rings = FRONTS.map(() => ref<SVGEllipseElement>())
  useTurning(5.4, phase => {
    const { flare, foot } = stage()
    const rate = speed(air()) / speed(inner())
    for (let index = 0; index < FRONTS.length; index += 1) {
      const ring = rings[index]!.value
      if (!ring) continue
      const share = (phase / svg.TAU * rate + index / FRONTS.length) % 1
      const there = share < 0.5 ? share * 2 : 2 - share * 2
      const wide  = 4 + there * flare * 0.55
      ring.cy.baseVal.value = svg.lerp(FACE, foot, there)
      ring.rx.baseVal.value = wide
      ring.ry.baseVal.value = wide * 0.26
    }
  }, plate)
  return rings
}

/**
 * The air washed by how warm it is, the water, the deck, both instruments, and
 * both beams.
 */
export function scene(stage: Stage, down: number, warm: number, rings: Ref<SVGEllipseElement | undefined>[]): VNode {
  const { across, flare, foot, radio, sound, water } = stage
  const beam = (x: number): string => svg.polygon([[x - 4, FACE], [x - flare * 0.6, foot + 8], [x + flare * 0.6, foot + 8], [x + 4, FACE]])
  return (
    <g>
      <rect class='fill-toronto-shown' height={water - FACE} style={{ opacity: `calc(${svg.fixed(1 - warm, 2)} * var(--tm-opacity-20))` }} width={across} x={0} y={FACE} />
      <rect class='fill-october-shown' height={water - FACE} style={{ opacity: `calc(${svg.fixed(warm, 2)} * var(--tm-opacity-26))` }} width={across} x={0} y={FACE} />
      <rect class='veil-toronto-shown/22 stroke-none' height={down - water} width={across} x={0} y={water} />
      <path class='pen-toronto-shown stroke-2' d={svg.level(water, 0, across)} />
      <path class='pen-ink stroke-3' d={svg.level(DECK, 16, across - 16)} stroke-linecap='round' />
      {[sound, radio].map(x => <path class='fill-ink' d={`M${x - 11} ${DECK + 4} h22 v9 h-5 l3 9 h-18 l3 -9 h-5 Z`} />)}
      <path class='veil-ube-shown/12 stroke-none' d={beam(sound)} />
      <path class='veil-seacaller-shown/24 stroke-none' d={beam(radio)} />
      <path class='pen-seacaller-shown stroke-2' d={svg.plumb(radio, FACE, foot + 8)} />
      {FRONTS.map((_, index) => <ellipse class='fill-none stroke-ube-shown stroke-2' cx={sound} ref={rings[index]} rx={4} ry={1} />)}
    </g>
  )
}

/**
 * A close view at the water, the true surface across it and a heavy line where
 * the instrument puts the surface, returned with where that line stands.
 */
export function loupe(x: number, water: number, radius: number, line: number, hue: string): VNode {
  return (
    <g>
      <circle class='fill-page stroke-none' cx={x} cy={water} r={radius} />
      <path class='veil-toronto-shown/34 stroke-none' d={`M${x - radius} ${water} H${x + radius} A${radius} ${radius} 0 0 1 ${x - radius} ${water} Z`} />
      <circle class='fill-none stroke-rule stroke-2' cx={x} cy={water} r={radius} />
      <path class='pen-toronto-shown stroke-1.5' d={svg.level(water, x - radius, x + radius)} />
      <path class={['fill-none stroke-3', hue]} d={svg.level(line, x - radius * 0.72, x + radius * 0.72)} stroke-linecap='round' />
    </g>
  )
}
