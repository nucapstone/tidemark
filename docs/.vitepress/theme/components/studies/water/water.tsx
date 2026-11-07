import * as svg from '@tidemark/kit/drawing'
import { type VNode, defineComponent } from 'vue'

import { LOOK, handle, useColumn, useTurning } from '../../../shared/drawn.tsx'
import { Casteele, TIDES } from './casteele.ts'
import { HUES, SKETCH, diagram, shaped } from './tide.tsx'

/**
 * The two curves on one time axis and the diagram beside or beneath them,
 * the gap between the curves filled, a handle on each of the pixels' first
 * two crests, and the pen the moment moves.
 */
const drawingOf = (casteele: Casteele, narrow: boolean): VNode => {
  const { across, curves, down } = casteele.layout.value
  const now   = casteele.tides.value
  const place = casteele.scale.value
  const [left, top, wide, tall] = curves
  const line  = (at: (phase: number) => number): svg.Point[] =>
    svg.sampled(0, svg.TAU * TIDES, 0.08, at).map(([phase, level]) => [place.x(phase), place.y(level)])
  const lower = line(phase => now.gauge(phase))
  const upper = line(phase => now.pixels(phase))
  const crest = (turn: number): svg.Point => [place.x(Math.PI / 2 + turn * svg.TAU + now.lag), place.y(1 + now.grow)]
  return (
    <svg aria-label='Two tide curves and the Van de Casteele diagram the gap between them draws' class={LOOK.drawing()} ref={casteele.drawing} role='group' viewBox={`0 0 ${across} ${down}`}>
      <text class='caps fill-celadon-text' x={left} y={top - 12}>Gauge</text>
      <text class='caps fill-apricot-text' x={left + 64} y={top - 12}>Pixels</text>
      <path class='veil-ube-shown/18' d={svg.polygon([...upper, ...lower.toReversed()])} />
      <path class='pen-grid' d={svg.level(place.y(0), left, left + wide)} />
      <path class={['fill-none stroke-2.5', HUES.gauge]} d={svg.trail(lower)} />
      <path class={['fill-none stroke-2.5', HUES.pixels]} d={svg.trail(upper)} />
      <line class='pen-quiet dash-dotted' ref={casteele.cursor} y1={top} y2={top + tall} />
      <line class='pen-ube-shown stroke-4' ref={casteele.gapBar} stroke-linecap='round' />
      {narrow ? null : <line class='pen-quiet dash-guide' ref={casteele.rule} />}
      {diagram(casteele.frame.value, now)}
      <circle class='fill-ink stroke-raised stroke-2' r={5} ref={casteele.pen} />
      {handle(casteele.later, crest(0), HUES.pixels, 'across')}
      {handle(casteele.taller, crest(1), HUES.pixels, 'down')}
    </svg>
  )
}

/**
 * Two tides on one time axis, one crest of the pixels' curve taken and slid
 * later and the next pulled taller, with the gap between the curves filled and
 * a bar reading that gap at each moment, which the pen plots on the diagram: the
 * gap across, the gauge's level up.
 */
export const VanDeCasteele = defineComponent({
  name: 'VanDeCasteele',

  setup() {
    const { box, narrow } = useColumn()
    const casteele = new Casteele(narrow)
    useTurning(10, casteele.write, box)

    return (): VNode => (
      <figure class={LOOK.base()} ref={box}>
        <div class={LOOK.plate()}>{drawingOf(casteele, narrow.value)}</div>
        {shaped(casteele.tides.value.shape)}
        <p class={LOOK.sketch()}>{SKETCH}</p>
      </figure>
    )
  }
})
