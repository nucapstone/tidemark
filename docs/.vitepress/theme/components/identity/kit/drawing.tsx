import * as svg                 from '@tidemark/kit/drawing'
import { defineComponent, ref } from 'vue'

import { ticking }                                from '../../../../lib/shared/drawing/frames.ts'
import { of }                                     from '../../../../lib/shared/drawing/paint.ts'
import { PARTS, type Scened, stepping, useParts } from './parts.tsx'

const CORNERS: readonly svg.Point[] = [[16, 92], [70, 92], [70, 28], [150, 28], [150, 70], [214, 70]]

/**
 * One path through six corners, drawn sharp under the same path with its
 * corners eased, over a rule of ticks, each written through the drawing
 * helpers.
 */
const Paths = defineComponent({
  setup: () => () => (
    <svg
      aria-label='One path drawn sharp and eased'
      class={PARTS.drawing()}
      innerHTML={[
        svg.el('path', { class: of('rail'), d: svg.trail(CORNERS) }),
        svg.el('path', { class: of('trace'), d: svg.eased(CORNERS, 14) }),
        svg.el('path', { class: of('tick'), d: svg.ticks(svg.range(16, 214, 22), 108, 6) })
      ].join('')}
      role='img'
      viewBox='0 0 230 120'
    />
  )
})

const CURVES = [
  { at: svg.smoothstep, name: 'smoothstep' },
  { at: svg.cubicInOut, name: 'cubicInOut' },
  { at: svg.easeOut, name: 'easeOut' }
] as const

const leftOf = (at: number): number => 10 + at * 98

/**
 * Where curve `at` stands a share `u` of the way along it, in its own square of
 * the plate.
 */
const along = (at: number, u: number): svg.Point => [leftOf(at) + u * 80, 10 + (1 - CURVES[at]!.at(u)) * 80]

/**
 * Each curve's whole line, drawn once, since only the dots move.
 */
const TRACES = CURVES.map((_, at) => svg.trail(svg.range(0, 1, 0.02).map(u => along(at, u))))

/**
 * Three of the curves a drawing steps through, side by side, a dot running
 * along each over the zoom's duration once a reader runs them.
 */
const Curves = defineComponent({
  setup() {
    const share = ref(0)
    const clock = ticking((seconds) => {
      share.value = Math.min(share.value + seconds * 1000 / svg.DURATIONS.zoom, 1)
      if (share.value === 1) clock.stop()
    })
    const run = (): void => {
      share.value = 0
      clock.start()
    }
    return () => (
      <div class={PARTS.well()}>
        <svg
          aria-label='Three curves a drawing steps through'
          class={PARTS.drawing()}
          role='img'
          viewBox='0 0 300 116'
        >
          {CURVES.flatMap((curve, at) => {
            const [x, y] = along(at, share.value)
            return [
              <path class={of('trace')} d={TRACES[at]} />,
              <circle class={of('bead')} cx={svg.fmt(x)} cy={svg.fmt(y)} r={4} />,
              <text class='fill-quiet text-11' x={leftOf(at)} y={110}>{curve.name}</text>
            ]
          })}
        </svg>
        {stepping('Run the curves', run)}
      </div>
    )
  }
})

/**
 * A plate's markup written through the drawing helpers beside the curves its
 * motion steps through.
 */
const Drawing = defineComponent({
  setup() {
    const part = useParts()
    return () => (
      <div class={PARTS.scene()}>
        {part('svg', [<span class={PARTS.caps()}>One path, sharp and eased</span>, <Paths />])}
        {part('timing', [<span class={PARTS.caps()}>Three curves</span>, <Curves />])}
      </div>
    )
  }
})

export const DRAWING: Scened = {
  examples : { svg: { 'Sharp and Eased': Paths }, timing: { 'Three Curves': Curves } },
  scene    : Drawing
}
