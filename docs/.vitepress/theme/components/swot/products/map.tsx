import * as svg                            from '@tidemark/kit/drawing'
import { tv }                              from 'tailwind-variants/lite'
import type { FunctionalComponent, VNode } from 'vue'

import * as data   from '../../../../lib/shared/data/products.ts'
import { LOOK }    from '../../../shared/drawn.tsx'
import { paintOf } from './paint.ts'

/**
 * The attributes ringing the map's words with their own stroke, drawn beneath
 * their fill.
 */
const HALO = { 'paint-order': 'stroke', 'stroke-linejoin': 'round' } as const
/**
 * How the marks over the samples stand, in pixels: the two circles of the
 * gauge's mark, how far over it its name stands, and where the bar marking a
 * kilometer starts, how tall its ends are, and the room before its word and
 * below the bar to the word's foot.
 */
const LAID = {
  bar  : { end: 5, left: 12, low: 4, over: 14, word: 8 },
  mark : { dot: 2, ring: 7 },
  name : 16
} as const
/**
 * The map's parts.
 */
const PARTS = tv({
  slots: {
    bar  : 'pen-ink stroke-1.5',
    cell : 'stroke-raised stroke-1',
    edge : 'pen-rule',
    halo : 'stroke-raised stroke-5',
    mark : 'fill-raised stroke-ink stroke-2',
    ring : 'pen-quiet stroke-1',
    room : 'fill-raised'
  }
})()

/**
 * Every sample of a product inside the frame as its whole cell, turned to the
 * pass's grid, with the boxes the frame keeps clear cut out of the cells.
 */
const cells = (product: data.Product, frame: data.Frame): VNode[] => {
  const side = product.grid * data.scaleOf(frame)
  return [
    ...painted(data.inFrame(product, frame, side * Math.SQRT1_2), ([x, y]) => (
      <rect
        class={PARTS.cell()}
        height={svg.fmt(side)}
        transform={`rotate(${svg.fmt(data.TURN)} ${svg.fmt(x)} ${svg.fmt(y)})`}
        width={svg.fmt(side)}
        x={svg.fmt(x - side / 2)}
        y={svg.fmt(y - side / 2)}
      />
    )),
    ...data.clearOf(frame).map(({ height, width, x, y }) => (
      <rect
        class={PARTS.room()}
        height={svg.fmt(height)}
        rx={height === width ? svg.fmt(height / 2) : 4}
        width={svg.fmt(width)}
        x={svg.fmt(x)}
        y={svg.fmt(y)}
      />
    ))
  ]
}

/**
 * Every sample of a product inside the frame as a dot, clear of the boxes the
 * frame keeps clear.
 */
const dots = (product: data.Product, frame: data.Frame): VNode[] => {
  const radius = data.radiusOf(product.grid, frame)
  return painted(
    data.inFrame(product, frame).filter(({ at }) => data.isClear(at, radius, frame)),
    ([x, y]) => <circle cx={svg.fmt(x)} cy={svg.fmt(y)} r={svg.fmt(radius)} />
  )
}

/**
 * `samples` as `drawn` draws each, gathered by the color each is painted.
 */
const painted = (samples: readonly data.Sample[], drawn: (at: svg.Point) => VNode): VNode[] =>
  [...Map.groupBy(samples, ({ step }) => step)].map(([step, held]) => (
    <g data-step={step} style={{ fill: paintOf(step) }}>{held.map(({ at }) => drawn(at))}</g>
  ))

/**
 * A ring at each Level 2 sample holding no good Level 3 value.
 */
const rings = (frame: data.Frame): VNode => (
  <g class={PARTS.ring()} data-part='lone'>
    {data.loneIn(frame).map(([x, y]) =>
      <circle cx={svg.fmt(x)} cy={svg.fmt(y)} r={svg.fmt(data.radiusOf(data.OPENS.grid, frame))} />)}
  </g>
)

/**
 * The gauge at the map's middle under its name, the bar marking a kilometer,
 * and the map's edge.
 */
const standing = ({ km, tall, wide }: data.Frame): VNode[] => {
  const { bar, mark, name } = LAID
  const middle              = { cx: svg.fmt(wide / 2), cy: svg.fmt(tall / 2) }
  const long                = wide / km
  return [
    <circle {...middle} class={PARTS.mark()} r={mark.ring} />,
    <circle {...middle} class='fill-ink' r={mark.dot} />,
    <text
      {...HALO}
      class={[LOOK.value(), PARTS.halo()]}
      text-anchor='middle'
      x={svg.fmt(wide / 2)}
      y={svg.fmt(tall / 2 - name)}
    >
      {data.named(data.GAUGE)}
    </text>,
    <g transform={`translate(${bar.left} ${svg.fmt(tall - bar.over)})`}>
      <path class={PARTS.bar()} d={`M0 ${-bar.end} V0 H${svg.fmt(long)} V${-bar.end}`} />
      <text {...HALO} class={[LOOK.label(), PARTS.halo()]} x={svg.fmt(long + bar.word)} y={bar.low}>
        1 km
      </text>
    </g>,
    <rect class={PARTS.edge()} height={svg.fmt(tall - 1)} width={svg.fmt(wide - 1)} x={0.5} y={0.5} />
  ]
}

/**
 * The water about the gauge, each sample of `product` inside `frame` painted by
 * its own value, a sample of the coarsest grid as its whole cell and any other
 * as a dot, and on Level 3 a ring where Level 2 holds a sample and Level 3 no
 * good value.
 */
export const PassMap: FunctionalComponent<{
  frame   : data.Frame
  product : data.Product
}> = ({ frame, product }) => (
  <svg
    aria-label={`${product.name}: ${data.inFrame(product, frame).length} samples in view, `
              + 'each painted by its own value'}
    class={[LOOK.drawing(), 'overflow-hidden']}
    role='img'
    viewBox={`0 0 ${frame.wide} ${frame.tall}`}
  >
    {product.level === 'l3' ? rings(frame) : null}
    {product.grid === data.COARSE ? cells(product, frame) : dots(product, frame)}
    {standing(frame)}
  </svg>
)
