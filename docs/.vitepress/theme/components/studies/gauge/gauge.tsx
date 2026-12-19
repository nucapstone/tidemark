import { Slider }           from '@tidemark/kit/controls'
import * as svg                 from '@tidemark/kit/drawing'
import { type VNode, defineComponent, mergeProps, ref } from 'vue'

import { COLUMNS, LOOK, MATH, inDrawing, snapped, useColumn, useLayout } from '../../../shared/drawn.tsx'
import { SKETCH, centimeters } from './air.ts'
import { UPDOWN, airHue, placed, reads } from './chips.tsx'
import { COLD, FACE, type Stage, WARM, loupe, scene, useFronts } from './deck.tsx'

/**
 * The drawing's places, with room above the deck for the instruments' names,
 * so a name never stands on the deck line, and the plate's height grown by
 * that much.
 */
const LAYOUT = {
  narrow : { across: COLUMNS.narrow, down: 356, flare: 52, foot: 214, head: 14, radio: 262, radius: 58, rail: 171, sound: 80, water: 276 },
  wide   : { across: COLUMNS.wide, down: 372, flare: 72, foot: 214, head: 20, radio: 518, radius: 72, rail: 344, sound: 170, water: 290 }
} as const
const INSIDE = 20
const REACH  = 13

/**
 * Where a chip stands and the surface it wears, so only what the reader takes
 * hold of and what it answers wear a chip, and the names stand in small
 * capitals on the plate.
 */
const SPOT    = 'absolute inline-flex -translate-x-1/2 -translate-y-1/2 items-center whitespace-nowrap'
const SURFACE = 'rounded-pill border border-hue raised-hue/14'
const FACES   = {
  grip    : `${SPOT} ${SURFACE} h-32 gap-8 border-2 raised-hue/24 px-14 font-numerals text-12.48 font-600 uppercase tracking-0.1 text-ink tabular-nums`,
  housing : `${SPOT} caps text-quiet tabular-nums`,
  name    : `${SPOT} caps font-600 text-hue-text`,
  reading : `${SPOT} ${SURFACE} h-24 px-10 caps text-ink tabular-nums`,
  sketch  : 'm-0 px-2 text-14/1.5 text-pretty text-quiet'
} as const

/** The figure the drawing stands in, its words a little further apart than a plain diagram's. */
const FIGURE = 'tr my-24 grid gap-14 select-none'

type Layout = (typeof LAYOUT)[keyof typeof LAYOUT]

/** The height on the rail of an air at `celsius`, cold at its foot. */
const railY = ({ foot }: Layout, celsius: number): number => svg.lerp(foot + 4, FACE + 18, (celsius - COLD) / (WARM - COLD))

/**
 * The words set over the drawing: the two names above the deck, the housing
 * beside its sensor, the air's chip on its rail, and each reading on the line
 * it reads, the ultrasonic's at `line`.
 */
const chipsOf = (layout: Layout, air: number, slider: Slider, narrow: boolean, line: number): VNode[] => {
  const { across, down, head, radio, rail, sound, water } = layout
  const at = (x: number, y: number, hue: string): Record<string, string> => placed([x, y + head], across, down + head, hue)
  const cm = centimeters(INSIDE, air)
  return [
    <span class={FACES.name} style={at(sound, 4, 'var(--tm-ube-shown)')}>Ultrasonic</span>,
    <span class={FACES.name} style={at(radio, 4, 'var(--tm-seacaller-shown)')}>Radar</span>,
    <span class={FACES.housing} style={at(narrow ? sound : sound - 90, FACE + 16, 'var(--tm-ube-shown)')}>{`Housing ${INSIDE} °C`}</span>,
    <span
      {...mergeProps(slider.thumb, slider.track)}
      class={[FACES.grip, 'cursor-grab touch-none outline-none duration-hover hover:raised-hue/28 focus-visible:focus-ring active:cursor-grabbing motion-safe:transition-colors']}
      style={[slider.track.style, at(rail, railY(layout, air), airHue(svg.clamp((air - COLD) / (WARM - COLD))))]}
    >
      {UPDOWN}{`Air ${Math.round(air)} °C`}
    </span>,
    <span class={FACES.reading} style={at(sound, line - 18, 'var(--tm-ube-shown)')}>{reads(cm)}</span>,
    <span class={FACES.reading} style={at(radio, water - 18, 'var(--tm-seacaller-shown)')}>reads true</span>
  ]
}

/**
 * The air the sound travels through, an ultrasonic and a radar sensor over one
 * water with the same air beneath both, where a reader drags the air's chip
 * along its rail and the ultrasonic's reading moves while the radar's holds,
 * the names above the deck, the housing beside its sensor, and each reading on
 * the line it reads.
 */
export const SoundAir = defineComponent({
  name: 'SoundAir',

  setup() {
    const { box, narrow } = useColumn()
    const drawing = ref<SVGSVGElement>()
    const air     = ref(32)
    const layout  = useLayout(LAYOUT, narrow)
    const slider  = new Slider(air, {
      fromPointer : event => {
        const y = inDrawing(drawing.value, event)[1] - layout.value.head
        return snapped(COLD + (y - railY(layout.value, COLD)) / (railY(layout.value, WARM) - railY(layout.value, COLD)) * (WARM - COLD), 0.8, INSIDE)
      },
      label       : 'The temperature of the air along the path',
      max         : WARM,
      min         : COLD,
      orientation : 'vertical',
      step        : 1,
      valueText   : value => `${Math.round(value)} degrees Celsius`
    })
    const stage = (): Stage => layout.value
    const rings = useFronts(stage, () => air.value, () => INSIDE, box)

    return (): VNode => {
      const { across, down, head, radio, radius, rail, sound, water } = layout.value
      const warm = svg.clamp((air.value - COLD) / (WARM - COLD))
      const line = water + svg.clamp(centimeters(INSIDE, air.value) / REACH, -1, 1) * radius * 0.8
      return (
        <figure {...slider.root} class={FIGURE} ref={box}>
          <div class={LOOK.plate()}>
            <svg aria-label='An ultrasonic and a radar sensor over one water, the same air beneath both' class={LOOK.drawing()} ref={drawing} role='group' viewBox={`0 0 ${across} ${down + head}`}>
              <g transform={`translate(0 ${head})`}>
                {scene(layout.value, down, warm, rings)}
                <path class='pen-rule stroke-3' d={svg.plumb(rail, railY(layout.value, COLD), railY(layout.value, WARM))} stroke-linecap='round' />
                {loupe(sound, water, radius, line, 'stroke-ube-shown')}
                {loupe(radio, water, radius, water, 'stroke-seacaller-shown')}
              </g>
            </svg>
            {chipsOf(layout.value, air.value, slider, narrow.value, line)}
          </div>
          <p class={FACES.sketch}>{SKETCH[0]}<var style={MATH}>T</var>{SKETCH[1]}</p>
        </figure>
      )
    }
  }
})
