import { Switch } from '@tidemark/kit/controls'
import * as svg from '@tidemark/kit/drawing'
import { usePreferredReducedMotion } from '@vueuse/core'
import { tv } from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent, onUnmounted, ref } from 'vue'

import * as palette from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS } from '../../../../lib/shared/identity/schemas.ts'
import * as lines from './lines.ts'
import { Pen } from './pen.ts'

/**
 * A height as the full chart's rules write it, as in `+1 m`.
 */
const FIGURE = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero', style: 'unit', unit: 'meter' })
/**
 * The ground, the words, and the quiet words every chart takes, which are the
 * page, the ink, and the quiet text of the dark scheme.
 */
const INKED = {
  ground: palette.swatch(palette.ROLES.page.dark),
  ink: palette.swatch(palette.ROLES.ink.dark),
  quiet: palette.swatch(palette.ROLES.quiet.dark)
}
/**
 * The parts of the series widget, the full chart on a plate with the hairline
 * edge, ruled in the grid's hue at half strength with each rule's height in
 * the numerals, each line drawn in its series' hue and the pen's nib shown
 * only while the pen moves, above the switches in two columns or three where
 * the widget has the room. A switch is its small chart beneath its place in
 * the order and its hue's name, cut off where it runs long and quiet until
 * the switch stands on, with the switch's own track in the corner, and the
 * small chart ringed in the link while a pointer or the focus rests on the
 * switch and grayed and dimmed while it stands off. Every other series'
 * line on a small chart is drawn in the grid's hue and the series' own over
 * them.
 */
const PARTS = tv({
  slots: {
    base: '@container grid gap-14',
    chart: 'block h-auto w-full',
    foot: 'flex justify-end',
    height: 'font-numerals text-10',
    line: 'fill-none stroke-2.4',
    name: 'min-w-0 truncate caps text-quiet duration-move group-on:text-ink motion-safe:transition-colors',
    nib: 'stroke-1.5',
    other: 'pen-grid stroke-1.2 opacity-60',
    own: 'fill-none stroke-2',
    plate: 'block overflow-hidden rounded-6 border border-rule',
    rules: 'stroke-grid stroke-1 opacity-50',
    tiles: 'grid grid-cols-2 gap-8 @min-520:grid-cols-3',

    small: [
      'col-span-full block overflow-hidden rounded-6 border border-rule motion-safe:transition',
      'group-hover:ring-2 group-hover:ring-link group-data-keyed:ring-2 group-data-keyed:ring-link',
      'group-not-on:opacity-35 group-not-on:grayscale-80'
    ],

    tile: [
      'group grid min-w-0 grid-cols-tile items-center gap-x-8 gap-y-5 text-left',
      '*:data-switch-control:col-start-2 *:data-switch-control:row-start-1'
    ]
  },

  variants: {
    moving: { false: { nib: 'opacity-0' }, true: { nib: 'opacity-100' } }
  }
})
/**
 * The heights the full chart is ruled at, every whole meter it spans.
 */
const RULES = svg.range(-Math.floor(WIDGETS.series.reach), Math.floor(WIDGETS.series.reach), 1)

/**
 * A chart's ground, laid across its whole box.
 */
const grounded = ({ height, width }: lines.Plot): VNode => (
  <rect height={height} style={{ fill: INKED.ground }} width={width} />
)

/**
 * The full chart's rules, each at a whole meter, beside the height each one
 * stands at.
 */
function ruled({ inset, width }: lines.Plot, spec: lines.Spec = WIDGETS.series): VNode[] {
  const at = (meters: number): number => lines.placed(0, meters, spec.chart, spec)[1]
  return [
    <path
      class={PARTS().rules()}
      d={RULES.map(meters => svg.level(at(meters), inset.left, width - inset.right)).join(' ')}
    />,
    ...RULES.map(meters => (
      <text
        class={PARTS().height()}
        dominant-baseline='central'
        style={{ fill: INKED.quiet }}
        text-anchor='end'
        x={svg.fmt(inset.left - spec.gutter)}
        y={svg.fmt(at(meters))}
      >
        {FIGURE.format(meters)}
      </text>
    ))
  ]
}

/**
 * One series' switch, laid as a small chart of every series' line under its
 * place in the order and its hue's name, its own line drawn in its hue over
 * the rest.
 */
export function tile(name: palette.DeclaredName, on: boolean, place: number, flipped: (on: boolean) => void): VNode {
  const { height, width } = WIDGETS.series.tile
  return (
    <Switch
      class={PARTS().tile()}
      on={on}
      onUpdate:on={flipped}
      style={{ '--tm-switch-hue': palette.swatch(name) }}
      tile={true}
    >
      {{
        default: () => [
          <span class={PARTS().name()}>
            <span aria-hidden='true'>{`${place + 1} · `}</span>
            {palette.NAMES[name]}
          </span>,
          <span class={PARTS().small()}>
            <svg aria-hidden='true' class={PARTS().chart()} viewBox={`0 0 ${width} ${height}`}>
              {grounded(WIDGETS.series.tile)}
              {lines.TILES.flatMap((d, at) => (at === place ? [] : [<path class={PARTS().other()} d={d} />]))}
              <path class={PARTS().own()} d={lines.TILES[place]} style={{ stroke: palette.swatch(name) }} />
            </svg>
          </span>
        ]
      }}
    </Switch>
  )
}

/**
 * The full chart on the chart ground, ruled at every whole meter, where each
 * series' line stands as far as its pen has drawn it and the pen's nib stands
 * at the line's end while the pen moves.
 */
const Chart = defineComponent({
  name: 'SeriesChart',
  props: { pens: { required: true, type: Array as PropType<readonly Pen[]> } },

  setup(props) {
    const { height, width } = WIDGETS.series.chart
    return () => (
      <svg
        aria-label='Example traces in the series order'
        class={PARTS().chart()}
        role='img'
        viewBox={`0 0 ${width} ${height}`}
      >
        {grounded(WIDGETS.series.chart)}
        {ruled(WIDGETS.series.chart)}
        {lines.LINES.map((line, at) => (
          <path
            class={PARTS().line()}
            d={line.path}
            pathLength={1}
            stroke-dasharray='1 1'
            stroke-dashoffset={svg.fixed(1 - props.pens[at]!.drawn.value, 4)}
            stroke-linecap='round'
            stroke-linejoin='round'
            style={{ stroke: palette.swatch(palette.SERIES[at]!) }}
            visibility={props.pens[at]!.drawn.value > 0 ? 'visible' : 'hidden'}
          />
        ))}
        {lines.LINES.map((line, at) => {
          const [cx, cy] = line.tipAt(props.pens[at]!.drawn.value)
          return (
            <circle
              class={PARTS({ moving: props.pens[at]!.moving.value }).nib()}
              cx={svg.fmt(cx)}
              cy={svg.fmt(cy)}
              r={WIDGETS.series.nib}
              style={{ fill: palette.swatch(palette.SERIES[at]!), stroke: INKED.ink }}
            />
          )
        })}
      </svg>
    )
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
    const pens = palette.SERIES.map(() => new Pen())
    const shown = ref(palette.SERIES.map(() => true))
    const calm = (): boolean => motion.value === 'reduce'
    const again = (): void => {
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
    onUnmounted(() => {
      for (const pen of pens) pen.stop()
    })
    return () => (
      <div class={PARTS().base()}>
        <div class={PARTS().plate()}>
          <Chart pens={pens} />
        </div>
        <div class={PARTS().tiles()}>
          {palette.SERIES.map((name, place) =>
            tile(name, shown.value[place]!, place, on => {
              flip(place, on)
            })
          )}
        </div>
        <div class={PARTS().foot()}>
          <button class='tm-button' onClick={again} type='button'>
            Draw them again
          </button>
        </div>
      </div>
    )
  }
})
