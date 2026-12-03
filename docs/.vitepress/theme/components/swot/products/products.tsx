import { WORDS, everyValue }                       from '@tidemark/kit/chrome'
import { Choice }                                  from '@tidemark/kit/controls'
import { type VNode, defineComponent, shallowRef } from 'vue'

import * as data   from '../../../../lib/shared/data/products.ts'
import { LOOK }    from '../../../shared/drawn.tsx'
import { PassMap } from './map.tsx'
import * as parts  from './parts.tsx'

/**
 * What one drawing of the figure reads: the choice that picks a product, the
 * map's frame, the product picked, and the layout its column takes.
 */
interface Drawn {
  readonly choice  : Choice<data.Product>
  readonly frame   : data.Frame
  readonly product : data.Product
  readonly tier    : parts.Tier
}

/**
 * How the map lays out on each column: the kilometers across it, its height as
 * a share of its width, and the width a desktop's rail and the gap beside it
 * take from it, in pixels.
 */
const LAID: Readonly<Record<parts.Tier, { beside: number, km: number, ratio: number }>> = {
  desk   : { beside: 336, ...data.WIDEST },
  phone  : { beside: 0, km: 4, ratio: 0.8 },
  tablet : { beside: 0, km: 7, ratio: 0.5 }
}
const { PARTS } = parts
/**
 * The sentence the rings are read by.
 */
const RINGED = 'A ring is a Level 2 sample holding no good Level 3 value.'

/**
 * The figure on a desktop's column, the map beside a rail of everything else.
 */
const desk = (drawn: Drawn): VNode => (
  <div class='flex items-start gap-32'>
    <div class='grid w-304 flex-none gap-20'>
      {switcher(drawn)}
      <div class='grid gap-10'>
        {parts.levelHead(drawn.product)}
        {parts.scale(drawn.product)}
      </div>
      {readout(drawn)}
      {said(drawn)}
    </div>
    <div class='min-w-0 flex-1'>{map(drawn)}</div>
  </div>
)

/**
 * A product's grid, reach, and size, each kept on one line, the reach and the
 * size starting a line of their own on a tablet.
 */
const facts = (product: data.Product, tier: parts.Tier): VNode => {
  const [grid, reach, size] = [
    `${data.spelled(product.grid)} grid`,
    `${data.spelled(product.reach)} reach`,
    data.sizeOf(product)
  ].map(fact => fact.replaceAll(' ', '\u{A0}'))
  return (
    <span class={PARTS.facts()}>
      {`${grid} · `}
      {tier === 'tablet' ? <br /> : null}
      {`${reach} · ${size}`}
    </span>
  )
}

const isRinged = ({ product }: Drawn): boolean => product.level === 'l3'

const map = ({ frame, product }: Drawn): VNode => <PassMap frame={frame} product={product} />

/**
 * The figure on a phone's column, with the sentence the rings are read by over
 * the map, its room kept where no ring is drawn.
 */
const phone = (drawn: Drawn): VNode => (
  <div class='grid gap-16'>
    {switcher(drawn)}
    <div class='grid gap-10'>
      {parts.levelHead(drawn.product)}
      {parts.scale(drawn.product)}
    </div>
    <div class='grid gap-8'>
      <span class={[PARTS.said(), { invisible: !isRinged(drawn) }]}>{RINGED}</span>
      {map(drawn)}
    </div>
    {readout(drawn)}
    {said(drawn)}
  </div>
)

/**
 * How many samples of the product the map shows, the size of a part of it, and
 * that size beside every other's.
 */
const readout = ({ frame, product }: Drawn): VNode => (
  <div aria-live='polite' class='grid gap-12'>
    <div class={PARTS.figures()}>
      {parts.figure(`${data.inFrame(product, frame).length}`, 'samples in view')}
      {parts.figure(data.sizeOf(product), 'a part of a pass')}
    </div>
    {parts.bar(product)}
  </div>
)

/**
 * Which pass the map is of and where its colors stop, and on a wider column
 * the sentence the rings are read by.
 */
const said = (drawn: Drawn): VNode => (
  <span class={PARTS.said()}>
    {`Pass ${data.NUMBER}, cycle ${data.CYCLE}. Colors stop ${data.SPAN * 100} cm either side of the middle.`}
    {isRinged(drawn) && drawn.tier !== 'phone' ? ` ${RINGED}` : null}
  </span>
)

/**
 * The products as a radio group of cards, each naming one beside its icon over
 * its facts.
 */
const switcher = ({ choice, tier }: Drawn): VNode => (
  <div {...choice.group} aria-label='Product' class={PARTS.cards({ tier })}>
    {data.PRODUCTS.map(product => (
      <label {...choice.option(product)} class={PARTS.card()}>
        {choice.radio(product)}
        <span class='flex items-center gap-8'>
          {parts.grain(product)}
          <span class={PARTS.name()}>{product.name}</span>
        </span>
        {facts(product, tier)}
      </label>
    ))}
  </div>
)

/**
 * The figure on a tablet's column, everything in one stack but the words about
 * a level, which its scale stands beside.
 */
const tablet = (drawn: Drawn): VNode => (
  <div class='grid gap-16'>
    {switcher(drawn)}
    <div class='grid grid-cols-2 items-end gap-24'>
      {parts.levelHead(drawn.product)}
      {parts.scale(drawn.product)}
    </div>
    {map(drawn)}
    {readout(drawn)}
    {said(drawn)}
  </div>
)

const LAYOUTS: Readonly<Record<parts.Tier, (drawn: Drawn) => VNode>> = { desk, phone, tablet }

/**
 * The water about one gauge as each product the fetch keeps holds one pass over
 * it, every sample of the product picked painted by its own value, over every
 * value folded shut as a table.
 */
export const PassesKept = defineComponent({
  name  : 'PassesKept',
  slots : WORDS,

  setup(_, { slots }) {
    const { box, tier, width } = parts.useTier()
    const picked               = shallowRef(data.OPENS)
    const choice               = new Choice(picked, data.PRODUCTS)
    return () => {
      const { beside, km, ratio } = LAID[tier.value]
      const wide                  = width.value - beside
      const frame                 = { km, tall: Math.round(wide * ratio), wide }
      return (
        <div class={LOOK.base()} data-visual='passes-kept'>
          <section class={[LOOK.chart(), PARTS.plate()]}>
            <div class={PARTS.top()}>
              <p class={PARTS.topic()}>{`One pass at ${data.GAUGE}, in each product’s own values`}</p>
              <span class={PARTS.aside()}>{`All three within ${data.spelled(data.REACH)} of a gauge`}</span>
            </div>
            <div class={PARTS.body()} ref={box}>
              {LAYOUTS[tier.value]({ choice, frame, product: picked.value, tier: tier.value })}
            </div>
          </section>
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})
