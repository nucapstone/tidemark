import { Card }                                    from '@tidemark/kit/chrome'
import { PAUSES, lerp }                            from '@tidemark/kit/drawing'
import { useSettled }                              from '@tidemark/kit/motion'
import { type VNode, Transition, defineComponent } from 'vue'

import { centimeters } from '../../../lib/shared/common/lengths.ts'
import * as found      from '../../../lib/shared/findings/traces.ts'
import { declared }    from '../../../lib/shared/identity/declared.ts'
import { LOOK }        from '../../shared/drawn.tsx'
import type { Family } from './page.ts'

export { figureOf, footOf } from '../../shared/cards.tsx'

/**
 * One row of the card a mark of a figure opens, its name beside its value,
 * after the class of the spot the figure draws it with, where the figure
 * draws it at all.
 */
export interface Fact {
  readonly name  : string
  readonly value : string
  readonly spot? : string
}

/**
 * The row every card on the offsets page closes on, the median anchor offset.
 */
export const ANCHORED: Fact = {
  name  : 'Median anchor offset',
  value : centimeters(found.ANCHOR_OFFSET, { signed: true })
}
/**
 * The classes of a mark that travels to its new place along the site's
 * settle and glide, set by its transform alone, so the browser carries it
 * between two states with nothing redrawn per frame, a second press
 * retargeting it from wherever it stands, and still where a reader prefers
 * reduced motion.
 */
export const MOVE = 'motion-safe:transition duration-settle ease-glide'
/**
 * The classes of words and panels fading on one spot along the site's settle.
 */
export const FADE = 'motion-safe:transition-opacity duration-settle ease-glide'
/**
 * The classes a `<Transition>` takes to fade its words or panel out as the
 * next fades in on the same spot.
 */
export const FADED = {
  enterActiveClass : FADE,
  enterFromClass   : 'opacity-0',
  leaveActiveClass : FADE,
  leaveToClass     : 'opacity-0'
} as const

/**
 * Places instants from `first` to `last`, in milliseconds, across `left` to
 * `right` pixels, a lone instant at the middle.
 */
export const alongTime = (
  first : number,
  last  : number,
  left  : number,
  right : number
): ((time: number) => number) => time =>
  lerp(left, right, last === first ? 0.5 : (time - first) / (last - first))

/**
 * Writes where a mark stands as the transform a CSS transition carries, in
 * the drawing's own units.
 */
export const at = (x: number, y: number, scale = 1): string =>
  `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)${scale === 1 ? '' : ` scale(${scale.toFixed(3)})`}`

/**
 * Writes a wait of `delay` ms as a count of the site's step pause, so the
 * wait reads from a declared value.
 */
export const paused = (delay: number): string =>
  delay === 0 ? '0ms' : `calc(${delay / PAUSES.step} * ${declared('pause-step')})`

/**
 * Holds a slot at least `wide` characters across, so a value changing in it
 * never shifts the words beside it.
 */
const slotted = (wide: number): Record<string, string> | undefined =>
  wide ? { minWidth: `${wide}ch` } : undefined

/**
 * Changes a value by fading the old words out as the new ones fade in on the
 * same spot, `delay` ms after the change, as a `<text>` in a drawing or as a
 * span holding its slot in a line.
 */
export const Swap = defineComponent({
  inheritAttrs : false,
  name         : 'Swap',
  props        : {
    anchor : { default: 'start', type: String },
    delay  : { default: 0, type: Number },
    svg    : { default: false, type: Boolean },
    text   : { required: true, type: String },
    wide   : { default: 0, type: Number },
    x      : { default: 0, type: Number },
    y      : { default: 0, type: Number }
  },

  setup(props, { attrs }) {
    const fade = { ...FADED, leaveActiveClass: `${FADE} col-start-1 row-start-1` }
    return () => {
      const style = { transitionDelay: paused(props.delay) }
      return props.svg
        ? (
          <Transition {...fade}>
            <text key={props.text} {...attrs} style={style} text-anchor={props.anchor} x={props.x}
              y={props.y}>
              {props.text}
            </text>
          </Transition>
        )
        : (
          <span class={['inline-grid tabular-nums', attrs.class as string]} style={slotted(props.wide)}>
            <Transition {...fade}>
              <span class='whitespace-nowrap col-start-1 row-start-1' key={props.text} style={style}>
                {props.text}
              </span>
            </Transition>
          </span>
        )
    }
  }
})

/**
 * Counts a length in centimeters over to each new value along the site's
 * settle, signed, in a slot as wide as `wide` characters.
 */
const Counted = defineComponent({
  name  : 'Counted',
  props : { value: { required: true, type: Number }, wide: { default: 0, type: Number } },

  setup(props) {
    const shown = useSettled(() => props.value)
    return () => (
      <span class='inline-block whitespace-nowrap tabular-nums' style={slotted(props.wide)}>
        {centimeters(shown.value, { signed: true })}
      </span>
    )
  }
})

/**
 * Stacks the number a figure leads with over its quiet lines, flush with the
 * column's start where it runs narrow and with its end elsewhere.
 */
export const stacked = (family: Family, lead: VNode, lines: readonly VNode[]): VNode => (
  <div class={['grid min-w-0 content-start gap-4', family.narrow.value ? 'text-start' : 'text-end']}>
    {lead}{lines}
  </div>
)

/**
 * Sets the number a figure leads with in the display serif, counting over to
 * each new value, above its quiet lines in the text serif.
 */
export const readout = (
  value  : number,
  lines  : readonly string[],
  family : Family,
  hue    = 'text-ink'
): VNode => stacked(
  family,
  <Counted class={['font-title text-32/normal', hue]} value={value} wide={8} />,
  lines.map(line => <p class='m-0 truncate font-text text-15/normal text-quiet' title={line}>{line}</p>)
)

/**
 * Sets the readout over a figure's cards, at the column's end where it runs
 * wide.
 */
export const head = (family: Family, shown: VNode): VNode =>
  <div class={family.narrow.value ? 'grid' : 'flex justify-end'}>{shown}</div>

/**
 * Lays one card of a figure on the house plate with the hairline edge, its
 * name in small capitals and, on the same baseline at its end, a value in
 * the numerals fading to each new one, over its drawing and the foot line
 * given.
 */
export const cardOf = (name: string, value: string, body: VNode, foot: VNode | null = null): VNode => (
  <section class={[LOOK.chart(), 'grid content-start gap-10 px-14 pt-12 pb-12']}>
    <div class='flex items-baseline justify-between gap-12'>
      <h3 class='m-0 caps text-quiet'>{name}</h3>
      <Swap class='justify-items-end font-numerals text-13 text-ink uppercase' text={value} />
    </div>
    {body}
    {foot}
  </section>
)

/**
 * Sets the card a mark of a figure opens, docked in the window's lower right
 * corner just above the filter's key, one layer over it, so it covers none
 * of the marks a reader points across: `title` in the card's band over each
 * of `facts` on a row of its own, its spot and name at the start and its
 * value at the end, an empty slot of the spot's width where a fact has none.
 */
export const factsCard = (title: string, facts: readonly Fact[], card: Card<found.Trace>): VNode => (
  <div class='tm-card pointer-events-none fixed right-16 bottom-104 w-station-card' id={card.id} role='tooltip'
    style={{ zIndex: 'calc(var(--vp-z-index-local-nav) + 1)' }}>
    <span class='tm-card-band block px-12 pt-8 pb-6 font-title text-15'>{title}</span>
    <ul class='m-0 grid list-none gap-4 px-12 py-8 text-12'>
      {facts.map(({ name, spot = '', value }) => (
        <li class='m-0 flex items-center gap-8'>
          <span aria-hidden='true' class={['inline-block size-8 shrink-0 rounded-pill', spot]} />
          <span class='flex-1 caps text-quiet'>{name}</span>
          <span class='font-numerals text-ink tabular-nums'>{value}</span>
        </li>
      ))}
    </ul>
  </div>
)

/**
 * Sets two cards beside each other where the column runs wide, and one over
 * the other where it runs narrow.
 */
export const pair = (family: Family, cards: readonly VNode[]): VNode => (
  <div class={['grid items-stretch gap-14', family.narrow.value ? 'grid-cols-1' : 'grid-cols-2']}>
    {cards}
  </div>
)

/**
 * Sets `rows` beneath the column names `heads` as a table, one line a row.
 */
export const tableOf = (
  heads : readonly string[],
  rows  : readonly (readonly (number | string)[])[]
): VNode[] => [
  <table>
    <thead>
      <tr>{heads.map(name => <th>{name}</th>)}</tr>
    </thead>
    <tbody>
      {rows.map(row => <tr>{row.map(cell => <td>{cell}</td>)}</tr>)}
    </tbody>
  </table>
]

/**
 * Holds what the card a mark of a figure on the offsets page opens shows,
 * which it lets go a beat after the pointer leaves the mark.
 */
export const useFacts = (): Card<found.Trace> => new Card(PAUSES.station)
