import { Switch } from '@tidemark/kit/controls'
import * as svg   from '@tidemark/kit/drawing'
import { promiseTimeout, transition, usePreferredReducedMotion } from '@vueuse/core'
import { type PropType, type VNode, defineComponent, h, onUnmounted, ref } from 'vue'

import * as palette from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }  from '../../../../lib/shared/identity/schemas.ts'

/**
 * One series' example line on a chart, as the points it runs through beside
 * how far along the line each point stands, and the path it draws.
 */
interface Line {
  lengths : readonly number[]
  path    : string
  points  : readonly svg.Point[]
}

type Plot = Spec['chart']

type Spec = typeof WIDGETS.series

/**
 * A height as the full chart's rules write it, as in `+1 m`.
 */
const FIGURE = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero', style: 'unit', unit: 'meter' })
/**
 * The ground, the words, and the quiet words every chart takes, which are the
 * page, the ink, and the quiet text of the dark scheme.
 */
const INKED = {
  '--tm-series-ground' : palette.swatch(palette.ROLES.page.dark),
  '--tm-series-ink'    : palette.swatch(palette.ROLES.ink.dark),
  '--tm-series-quiet'  : palette.swatch(palette.ROLES.quiet.dark)
}
/**
 * The heights the full chart is ruled at, every whole meter it spans.
 */
const RULES = svg.range(-Math.floor(WIDGETS.series.reach), Math.floor(WIDGETS.series.reach), 1)
/**
 * Each series' example line, as its height at each hour, in the series order.
 */
const TRACES = palette.SERIES.map((_, place) => traced(place))
/**
 * Each series' line on the full chart.
 */
const LINES = TRACES.map(trace => lined(plotted(WIDGETS.series.chart, trace)))
/**
 * Each series' line on the small charts, as the path it draws.
 */
const TILES = TRACES.map(trace => svg.trail(plotted(WIDGETS.series.tile, trace)))

/**
 * A chart's ground, laid across its whole box.
 */
const grounded = ({ height, width }: Plot): VNode => h('rect', { class: 'tm-series-ground', height, width })

/**
 * A line through `points`, beside how far along it each point stands.
 */
function lined(points: readonly svg.Point[]): Line {
  const lengths = [0]
  for (const [at, point] of points.slice(1).entries()) {
    lengths.push(lengths[at]! + svg.distance(points[at]!, point))
  }
  return { lengths, path: svg.trail(points), points }
}

/**
 * Where a height `meters` above zero stands on `plot`, `hour` hours along.
 */
function placed(hour: number, meters: number, plot: Plot, spec: Spec = WIDGETS.series): svg.Point {
  const { height, inset, width } = plot
  return [
    inset.left + hour / spec.hours * (width - inset.left - inset.right),
    inset.top + (1 - (meters + spec.reach) / (2 * spec.reach)) * (height - inset.top - inset.bottom)
  ]
}

/**
 * An example line's heights as the points they stand at on `plot`.
 */
function plotted(plot: Plot, trace: readonly svg.Point[]): svg.Point[] {
  return trace.map(([hour, meters]) => placed(hour, meters, plot))
}

/**
 * The full chart's rules, each at a whole meter, beside the height each one
 * stands at.
 */
function ruled({ inset, width }: Plot, spec: Spec = WIDGETS.series): VNode[] {
  const at = (meters: number): number => placed(0, meters, spec.chart, spec)[1]
  return [
    h('path', {
      class : 'tm-series-rules',
      d     : RULES.map(meters => svg.level(at(meters), inset.left, width - inset.right)).join(' ')
    }),
    ...RULES.map(meters => h('text', {
      class : 'tm-series-height',
      x     : svg.fmt(inset.left - spec.gutter),
      y     : svg.fmt(at(meters))
    }, FIGURE.format(meters)))
  ]
}

/**
 * One series' switch, laid as a small chart of every series' line under its
 * place in the order and its hue's name, its own line drawn in its hue over
 * the rest.
 */
export function tile(name: palette.DeclaredName, on: boolean, place: number, flipped: (on: boolean) => void): VNode {
  const { height, width } = WIDGETS.series.tile
  return h(Switch, {
    'class'       : 'tm-series-tile',
    'on'          : on,
    'onUpdate:on' : flipped,
    'style'       : { '--tm-switch-hue': palette.swatch(name) },
    'tile'        : true
  }, () => [
    h('span', { class: 'tm-caps tm-series-name' }, [
      h('span', { 'aria-hidden': 'true' }, `${place + 1} · `),
      palette.NAMES[name]
    ]),
    h('span', { class: 'tm-series-plate' }, [
      h('svg', { 'aria-hidden': 'true', class: 'tm-series-small', viewBox: `0 0 ${width} ${height}` }, [
        grounded(WIDGETS.series.tile),
        ...TILES.flatMap((d, at) => at === place ? [] : [h('path', { class: 'tm-series-other', d })]),
        h('path', { class: 'tm-series-own', d: TILES[place], style: { stroke: palette.swatch(name) } })
      ])
    ])
  ])
}

/**
 * Where the pen stands once it has drawn `share` of `line`, measured along
 * the line's length.
 */
function tipOf({ lengths, points }: Line, share: number): svg.Point {
  const reach    = share * lengths.at(-1)!
  const after    = svg.clamp(lengths.findLastIndex(length => length < reach) + 1, 1, points.length - 1)
  const [x0, y0] = points[after - 1]!
  const [x1, y1] = points[after]!
  const part     = (reach - lengths[after - 1]!) / (lengths[after]! - lengths[after - 1]!)
  return [x0 + (x1 - x0) * part, y0 + (y1 - y0) * part]
}

/**
 * The example line of the series at `place` in the order, as the height of
 * its lunar and its solar tide together at each hour.
 */
function traced(place: number, spec: Spec = WIDGETS.series): svg.Point[] {
  return svg.sampled(0, spec.hours, spec.step, hour => [spec.lunar, spec.solar].reduce((sum, tide) =>
    sum + (tide.height - place * tide.fall) * Math.sin(svg.TAU * hour / tide.period - place * tide.lag), 0))
}

/**
 * The pen that draws one series' line on the full chart and lifts it off,
 * where a newer move stops whatever move is still running on the same line.
 */
class Pen {
  readonly drawn  = ref(1)
  readonly moving = ref(false)

  #run = 0

  /**
   * Lifts the whole line off at once.
   */
  clear(): void {
    this.stop()
    this.drawn.value = 0
  }

  /**
   * Draws the whole line on or lifts it off, starting `wait` milliseconds
   * from now, over the share of the pen's time that the part of the line
   * left to move takes. A reader who prefers reduced motion sees the line
   * land at once.
   *
   * Args:
   *   calm : Whether the reader prefers reduced motion.
   *   on   : Whether the pen draws the line on rather than lifting it off.
   *   wait : Milliseconds before the pen sets off.
   *   spec : How long the pen takes and the curve it moves along.
   */
  async move(calm: boolean, on: boolean, wait = 0, spec: Spec = WIDGETS.series): Promise<void> {
    this.stop()
    const run = this.#run
    const to  = on ? 1 : 0
    if (wait > 0 && !calm) await promiseTimeout(wait)
    if (run !== this.#run) return
    if (calm) {
      this.drawn.value = to
      return
    }
    this.moving.value = true
    await transition(this.drawn, this.drawn.value, to, {
      abort    : () => run !== this.#run,
      duration : Math.abs(to - this.drawn.value) * (on ? spec.draw : spec.lift),
      easing   : spec.curve
    })
    if (run === this.#run) this.moving.value = false
  }

  /**
   * Stops whatever move is running on the line, leaving the line where the
   * pen stood.
   */
  stop(): void {
    this.#run        += 1
    this.moving.value = false
  }
}

/**
 * The full chart on the chart ground, ruled at every whole meter, where each
 * series' line stands as far as its pen has drawn it and the pen's nib rides
 * the line's end while the pen moves.
 */
const Chart = defineComponent({
  name  : 'SeriesChart',
  props : { pens: { required: true, type: Array as PropType<readonly Pen[]> } },

  setup(props) {
    const { height, width } = WIDGETS.series.chart
    return () => h('svg', {
      'aria-label' : 'Example traces in the series order',
      'class'      : 'tm-series-chart',
      'role'       : 'img',
      'viewBox'    : `0 0 ${width} ${height}`
    }, [
      grounded(WIDGETS.series.chart),
      ...ruled(WIDGETS.series.chart),
      ...LINES.map((line, at) => h('path', {
        'class'             : 'tm-series-line',
        'd'                 : line.path,
        'pathLength'        : 1,
        'stroke-dasharray'  : '1 1',
        'stroke-dashoffset' : svg.fixed(1 - props.pens[at]!.drawn.value, 4),
        'style'             : { stroke: palette.swatch(palette.SERIES[at]!) },
        'visibility'        : props.pens[at]!.drawn.value > 0 ? 'visible' : 'hidden'
      })),
      ...LINES.map((line, at) => {
        const [cx, cy] = tipOf(line, props.pens[at]!.drawn.value)
        return h('circle', {
          class : ['tm-series-nib', { 'tm-series-moving': props.pens[at]!.moving.value }],
          cx    : svg.fmt(cx),
          cy    : svg.fmt(cy),
          r     : WIDGETS.series.nib,
          style : { fill: palette.swatch(palette.SERIES[at]!) }
        })
      })
    ])
  }
})

/**
 * The series widget, the full chart every series is drawn on above a switch
 * for each series laid as a small chart of its own. Turning a switch off
 * dims its small chart and lifts its line off the full chart behind a pen
 * running back along it, and turning it on draws the line on again, the pen
 * taking only the share of its time the part left to move takes. Drawing
 * every line again lifts each one shown and draws them on in the series
 * order, one after another.
 */
export const Series = defineComponent({
  name: 'Series',

  setup() {
    const motion = usePreferredReducedMotion()
    const pens   = palette.SERIES.map(() => new Pen())
    const shown  = ref(palette.SERIES.map(() => true))
    const calm   = (): boolean => motion.value === 'reduce'
    const again  = (): void => {
      const lit = pens.filter((_, at) => shown.value[at])
      for (const [rank, pen] of lit.entries()) {
        pen.clear()
        void pen.move(calm(), true, rank * WIDGETS.series.again)
      }
    }
    const flip = (at: number, on: boolean): void => {
      shown.value[at] = on
      void pens[at]!.move(calm(), on)
    }
    onUnmounted(() => { for (const pen of pens) pen.stop() })
    return () => h('div', { class: 'tm-series', style: INKED }, [
      h('div', { class: 'tm-series-plate' }, [h(Chart, { pens })]),
      h('div', { class: 'tm-series-tiles' }, palette.SERIES.map((name, place) =>
        tile(name, shown.value[place]!, place, on => { flip(place, on) }))),
      h('div', { class: 'tm-series-foot' }, [
        h('button', { class: 'tm-button', onClick: again, type: 'button' }, 'Draw them again')
      ])
    ])
  }
})
