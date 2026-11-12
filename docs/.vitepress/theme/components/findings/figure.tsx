import { everyValue }                              from '@tidemark/kit/chrome'
import { PAUSES, lerp }                             from '@tidemark/kit/drawing'
import { useSettled }                              from '@tidemark/kit/motion'
import { type VNode, Transition, defineComponent } from 'vue'

import { centimeters } from '../../../lib/shared/common/lengths.ts'
import { declared }    from '../../../lib/shared/identity/declared.ts'
import { LOOK }        from '../../shared/drawn.tsx'
import type { Family } from './page.ts'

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
 * Sets two cards beside each other where the column runs wide, and one over
 * the other where it runs narrow.
 */
export const pair = (family: Family, cards: readonly VNode[]): VNode => (
  <div class={['grid items-stretch gap-14', family.narrow.value ? 'grid-cols-1' : 'grid-cols-2']}>
    {cards}
  </div>
)

/**
 * Sets the line a press opens at a card's foot, a name in small capitals and
 * its value in the numerals on one baseline, holding its room while empty.
 */
export const pressed = (name: string, value: string): VNode => (
  <div class='flex min-h-20 items-baseline justify-between gap-12 border-t border-rule pt-8'>
    <span class='truncate caps text-quiet'>{name}</span>
    <span class='shrink-0 font-numerals text-13 text-ink uppercase tabular-nums'>{value}</span>
  </div>
)

/**
 * Stands a figure's parts one card under the next, measured for the
 * column's width, with every value it draws folded shut beneath as a table.
 */
export const figureOf = (
  visual : string,
  family : Family,
  parts  : readonly (VNode | null)[],
  table  : () => VNode[]
): VNode => (
  <div class={LOOK.base()} data-visual={visual} ref={family.box}>
    {parts}
    {everyValue(table)}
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
