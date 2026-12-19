import { Slider } from '@tidemark/kit/controls'
import { clamp, lerp, level, xy } from '@tidemark/kit/drawing'
import { type Ref, type VNode, ref } from 'vue'

import type { Coast } from './coast.tsx'
import type { Moves } from './moves.tsx'
import { type Key, type Setting, SETTINGS } from '../../../../lib/shared/schedule/swath.ts'
import { REACH, hueOf, pictureOf, receded } from './settings.tsx'

/**
 * The width every switch on a line takes, which the longest name fills.
 */
const SWITCH = 140

/**
 * The knob of a slider at `x` and `y`, held through `slider`.
 */
const knobAt = (slider: Slider, x: number, y: number): VNode => (
  <g {...slider.thumb} class='group/knob cursor-grab outline-none active:cursor-grabbing' transform={`translate(${xy([x, y])})`}>
    <circle fill='none' pointer-events='all' r={20} />
    <circle class='fill-raised stroke-current stroke-2.5 duration-hover group-hover/knob:stroke-3.5 group-focus-visible/knob:stroke-link motion-safe:transition-all' r={9} />
    <circle class='fill-current' r={3} />
  </g>
)

/**
 * The size the sliders' pictures are drawn at, against the pictures' own.
 */
const SIZE = 0.7

/**
 * How far in from each end of a slider its run begins, past the picture there.
 */
const PAD = Math.round(14 + 40 * SIZE)

/**
 * A slider lying flat, `wide` across, its knob at `value`, its pictures of the
 * setting at either end of its reach, and its run filled from the middle.
 */
const sliderOf = (setting: Setting, slider: Slider, svg: Ref<SVGSVGElement | undefined>, wide: number, value: number): VNode => {
  const [low, high] = [PAD, wide - PAD]
  const x   = lerp(low, high, (value + REACH) / (2 * REACH))
  const mid = (low + high) / 2
  const y   = 22
  return (
    <svg
      {...slider.track}
      class='tr block cursor-pointer overflow-visible'
      data-slider={setting.key}
      height={44}
      ref={svg}
      style={{ color: hueOf(setting.slot), touchAction: 'pan-y' }}
      width={wide}
    >
      {pictureOf(setting, -REACH, 2 + 20 * SIZE, y, SIZE)}
      {pictureOf(setting, REACH, wide - 2 - 20 * SIZE, y, SIZE)}
      <path class='stroke-rule stroke-4' d={level(y, low, high)} stroke-linecap='round' />
      <path class='stroke-current stroke-4' d={level(y, mid, x)} stroke-linecap='round' />
      <path class='pen-quiet stroke-1.5' d={`M${mid} ${y - 7}V${y + 7}`} />
      {knobAt(slider, x, y)}
    </svg>
  )
}

/**
 * The settings' controls, each a slider lying flat with its pictures at
 * either end, behind a switch in the setting's own hue. Each slider reads the
 * run it was last drawn at.
 */
export function useControls(coast: Coast, moves: Moves) {
  const { shape } = coast
  const { switched, take } = moves
  const svgs    = Object.fromEntries(SETTINGS.map(({ key }) => [key, ref<SVGSVGElement>()])) as Record<Key, Ref<SVGSVGElement | undefined>>
  const runs    = Object.fromEntries(SETTINGS.map(({ key }) => [key, [0, 1]])) as Record<Key, [number, number]>
  const sliders = Object.fromEntries(SETTINGS.map(({ key, name }) => [key, new Slider(shape[key], {
    fromPointer : event => {
      const [low, high] = runs[key]
      return lerp(-REACH, REACH, clamp((event.clientX - svgs[key].value!.getBoundingClientRect().left - low) / (high - low)))
    },
    label     : name,
    max       : REACH,
    min       : -REACH,
    pans      : true,
    step      : 0.05,
    valueText : at => `${Math.round(at * 100)} percent of the sketch’s reach`
  })])) as Record<Key, Slider>

  /** A slider lying flat, `wide` across, reading the run it is drawn at. */
  const flat = (setting: Setting, wide: number): VNode => {
    runs[setting.key] = [PAD, wide - PAD]
    return sliderOf(setting, sliders[setting.key], svgs[setting.key], wide, shape[setting.key].value)
  }

  /**
   * One setting on one line, its switch and then its slider, `wide` across,
   * the switch held to one width so every slider starts on one column.
   */
  const line = (setting: Setting, wide: number): VNode => (
    <div {...sliders[setting.key].root} class='flex items-center gap-12' data-row={setting.key}>
      <div class='grid flex-none' style={{ width: `${SWITCH}px` }}>{switched.toggle(setting, () => { moves.before.mark(setting) })}</div>
      <div style={receded(!switched.on[setting.key])} {...take(setting)}>{flat(setting, wide - SWITCH - 12)}</div>
    </div>
  )

  return { line }
}
