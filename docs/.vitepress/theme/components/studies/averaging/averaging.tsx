import { fixed, fmt, xy }          from '@tidemark/kit/drawing'
import { type VNode, computed, defineComponent, ref, useId } from 'vue'

import { Chipped }                    from '../../../../lib/shared/offset/chips.ts'
import { HUES, type Hue }             from '../../../../lib/shared/offset/drawn.ts'
import { LOOK, useColumn }            from '../../../shared/drawn.tsx'
import { PLATE, SKETCHED }            from '../common/plate.tsx'
import { MOST, SCATTER, type Scene, drawn, leftOf, placed } from './model.ts'
import { GAUGE_X, gaugeOf }           from './pier.tsx'
import { Rail }                       from './rail.tsx'

/**
 * The hues the drawing names its parts in, each a hue the offset widget's
 * chips already take: the gauge's level in the water's blue, the scatter in
 * celadon, the reading in ube, and the offset in apricot.
 */
const HUE: Readonly<Record<'gauge' | 'offset' | 'reading' | 'scatter', Hue>> = {
  gauge   : HUES.tidal,
  offset  : HUES.offset,
  reading : { fill: 'fill-ube-shown', stroke: 'stroke-ube-shown', text: 'fill-ube-text' },
  scatter : { fill: 'fill-celadon-shown', stroke: 'stroke-celadon-shown', text: 'fill-celadon-text' }
}

/**
 * The drawing's sizes, in its pixels and illustrative only: its height, the
 * offset the satellite reads above the gauge, and the room the chips keep from
 * the drawing's top and from the right edge, where the offset's bracket stands.
 */
const HEIGHT = 236
const OFFSET = 40
const ROOM   = { right: 26, top: 16 } as const

/**
 * The passes the drawing averages, the same draws on every visit.
 */
const DRAWS = drawn(MOST, 52)

/**
 * A figure four mono places wide, so a chip holding it never changes width.
 */
const padded = (value: string): string => value.padStart(4, ' ')

/**
 * Every chip the drawing sets, laid out once, the scatter's laid out for every
 * count, so a count's change only picks one.
 */
const CHIPS = {
  gauge   : new Chipped(HUE.gauge, 'Gauge level'),
  offset  : new Chipped(HUE.offset, 'Offset', padded('100%')),
  scatter : Array.from({ length: MOST }, (_, at) => new Chipped(HUE.scatter, 'Scatter', padded(`${Math.round(leftOf(at + 1) * 100)}%`)))
}

/**
 * The classes of a part that glides to its new place as the count changes.
 */
const GLIDING = 'ease-glide motion-safe:transition-transform motion-safe:duration-fill'

/**
 * The averages a count of passes reaches over `scene` about `aim`.
 */
const averageOf = (scene: Scene, aim: number, count: number): number =>
  DRAWS.slice(0, count).reduce((sum, one) => sum + placed(scene, aim, one), 0) / count

/**
 * The strokes of the `count` passes counted about `aim` across `span`, those
 * past the `was` drawn before fading in one after another.
 */
const passesOf = (scene: Scene, aim: number, span: number, count: number, was: number): VNode[] => DRAWS.map((one, index) => (
  <path
    class={['pen-ube-shown stroke-2 ease-glide motion-safe:transition-opacity motion-safe:duration-fade', index < count ? 'opacity-45' : 'opacity-0']}
    d={`M${xy([scene.left + (index * 0.618034 % 1) * (span - 14), placed(scene, aim, one)])}h14`}
    stroke-linecap='round'
    style={{ transitionDelay: index >= was && index < count ? `${Math.min(600, (index - was) * 600 / Math.max(1, count - was))}ms` : '0ms' }}
  />
))

/**
 * The gauge on its pier, its level, the scatter's band about the average of
 * `count` passes, the passes themselves, the average, the offset's bracket,
 * and the chips naming them, the sea's gradient under the id `sea`.
 */
const drawingOf = (scene: Scene, count: number, was: number, sea: string): VNode[] => {
  const { left, level, right } = scene
  const end     = Math.max(left, right - ROOM.right)
  const aim     = level - OFFSET
  const average = averageOf(scene, aim, count)
  const share   = leftOf(count)
  const lifted  = Math.max(ROOM.top + 13, average - SCATTER * share - 18)
  return [
    gaugeOf(scene, sea),
    <path class='pen-ink dash-datum stroke-1.5' d={`M${GAUGE_X + 14} ${level}H${right}`} />,
    <g class={GLIDING} style={{ transform: `translateY(${fmt(average)}px) scaleY(${fixed(share, 3)})` }}>
      <rect class='veil-celadon-shown/16 stroke-none' height={2 * SCATTER} width={end - left} x={left} y={-SCATTER} />
      <path class='pen-celadon-shown stroke-1' d={`M${left} ${-SCATTER}H${end}M${left} ${SCATTER}H${end}`} vector-effect='non-scaling-stroke' />
    </g>,
    ...passesOf(scene, aim, end - left, count, was),
    <g class={GLIDING} style={{ transform: `translateY(${fmt(average)}px)` }}>
      <path class='pen-ube-shown stroke-4' d={`M${left} 0H${end}`} stroke-linecap='round' />
    </g>,
    <g class={GLIDING} style={{ transform: `translate(${right - 10}px, ${level}px) scaleY(${fixed((average - level) / 100, 5)})` }}>
      <path class='pen-apricot-shown stroke-2' d='M0 0V100M-5 100h10M-5 0h10' vector-effect='non-scaling-stroke' />
    </g>,
    <g innerHTML={CHIPS.offset.at([end, level + 22], 'end')} />,
    <g class={GLIDING} style={{ transform: `translateY(${fmt(lifted)}px)` }} innerHTML={CHIPS.scatter[count - 1]!.at([end, 0], 'end')} />,
    // The gauge's chip goes over every pass, so no stroke crosses its words.
    <g innerHTML={CHIPS.gauge.at([GAUGE_X - 18, level + 22])} />
  ]
}

/**
 * What more passes do, one reading over one gauge on its pier, where a reader
 * moves the count of passes along the rail beneath and the scatter the average
 * still carries narrows as a celadon band, while the offset holds as an
 * apricot bracket from the gauge's level to the average, a chip giving the
 * share of each that is left.
 */
export const PassAveraging = defineComponent({
  name: 'PassAveraging',

  setup() {
    const { across, box } = useColumn()
    const scope = useId()
    const count = ref(1)
    let shown   = 1
    const scene = computed<Scene>(() => ({
      height : HEIGHT,
      left   : GAUGE_X + 30,
      level  : Math.round(HEIGHT * 0.5),
      right  : across.value - 16,
      width  : across.value - 2
    }))

    return (): VNode => {
      const view = (
        <figure class={PLATE.base()} ref={box}>
          <div class={PLATE.frame()}>
            <svg
              aria-label={`One gauge, ${count.value} ${count.value === 1 ? 'pass' : 'passes'} averaged`}
              class={[PLATE.drawing(), 'tr']}
              height={scene.value.height}
              role='img'
              width={scene.value.width}
            >{drawingOf(scene.value, count.value, shown, `${scope}-sea`)}</svg>
            <div class='px-12 pb-4'>
              <Rail count={count.value} onUpdate:count={(value: number) => { count.value = value }} />
            </div>
          </div>
          <p class={LOOK.sketch()}>{SKETCHED}</p>
        </figure>
      )
      shown = count.value
      return view
    }
  }
})
