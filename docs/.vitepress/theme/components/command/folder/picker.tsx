import { vFit } from '@tidemark/kit/chrome'
import { flag } from '@tidemark/kit/drawing'
import { tv }   from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent, onMounted, withDirectives } from 'vue'

import type { Reading } from '../../../../lib/shared/command/readings.ts'
import { Rows }         from './rows.ts'

/**
 * The parts of the rows a folder holds, each tint mixed from the hue the
 * panel hands its parts: a search row ruled off beneath, rows a fixed height
 * apart that scroll inside a box five rows tall, or four beneath a search row,
 * each washed in the hue while it is pointed at or focused, a mark ahead of
 * its name, the name's matched words washed, a bar for a number, a tag on the
 * value an option rests at, and a foot ruled off above that reads the pointed
 * row in full.
 */
const PARTS = tv({
  slots: {
    bar      : 'h-4 w-96 flex-none rounded-2 wash-ink/8',
    base     : 'box-border flex h-full flex-col px-4 pt-10 pb-8',
    caps     : 'tm-caps text-hue-ink',
    count    : 'flex-none font-numerals text-11 leading-1 text-quiet',
    fallback : 'tm-caps ml-auto flex-none rounded-3 px-5 py-3 text-8.96 text-quiet ringed-hue-ink/30',
    find     : 'mt-0 mr-12 mb-4 ml-20 flex h-28 flex-none items-baseline gap-10 border-b edge-hue-ink/18',
    mark     : 'w-12 flex-none text-center font-numerals text-12/1 font-700 text-hue-ink',
    none     : 'm-0 px-20 py-4 font-text text-14 leading-20 text-quiet italic',
    reach    : 'block h-full rounded-2 bg-hue',
    rows     : 'flex-none scrollbar-thin overflow-y-auto overscroll-contain',

    foot: [
      'mt-auto mr-12 mb-0 ml-20 box-border h-43 flex-none overflow-hidden border-t edge-hue-ink/18 pt-6',
      'font-text text-13.5 leading-18 text-quiet italic *:bg-transparent *:p-0 *:text-12 *:not-italic'
    ],
    name: [
      'min-w-0 overflow-hidden font-text text-14 leading-20 whitespace-nowrap',
      '*:rounded-2 *:wash-hue/34 *:text-inherit'
    ],
    query: [
      'min-w-0 flex-1 border-0 bg-transparent font-text text-14.5 leading-28 text-ink italic caret-hue-ink',
      'focus:outline-none'
    ],
    row: [
      'box-border flex h-28 w-full cursor-pointer items-center gap-6 rounded-6 border-0 bg-transparent pr-12 pl-2',
      'text-left text-ink focus-visible:wash-hue/20 focus-visible:outline-none data-pointed:wash-hue/20',
      'motion-safe:transition-colors motion-safe:duration-hover'
    ]
  },
  variants: {
    bars     : { false: { name: 'flex-auto' }, true: { name: 'w-em-4.5 flex-none text-right' } },
    mark     : { aim: { mark: 'before:content-aim' }, check: { mark: 'before:content-check' } },
    picked   : { true: { name: 'text-hue-ink' } },
    searched : { false: { rows: 'h-140' }, true: { rows: 'h-112' } }
  }
})

const SLOTS = PARTS()

/**
 * How far along its bar a number's row reads, which is its share of the
 * largest value, or on a logarithmic scale where the values span more than
 * twelve times over, so the small presets still read apart.
 */
function share(value: string, readings: readonly Reading[]): number {
  const values        = readings.map(reading => Number(reading.value))
  const [least, most] = [Math.min(...values), Math.max(...values)]
  return most / least > 12
    ? Math.log(Number(value) / (least / 2)) / Math.log(most / (least / 2))
    : Number(value) / most
}

/**
 * The search row above a list of words, which keeps the caret while the arrows
 * move the pointer.
 */
const finder = (rows: Rows): VNode => (
  <label class={SLOTS.find()}>
    <span class={SLOTS.caps()}>find</span>
    <input
      aria-activedescendant={rows.pointed.value ? `${rows.id}-${rows.pointed.value}` : undefined}
      aria-autocomplete='list'
      aria-controls={`${rows.id}-rows`}
      aria-expanded='true'
      aria-label={`Find a ${rows.given.noun}`}
      autocomplete='off'
      class={SLOTS.query()}
      onInput={(event: Event) => {
        rows.query.value = (event.target as HTMLInputElement).value
        rows.point(rows.found.value[0]?.value ?? null)
      }}
      placeholder={`find a ${rows.given.noun}`}
      ref={rows.search}
      role='combobox'
      spellcheck='false'
      type='text'
      value={rows.query.value}
    />
    <span class={SLOTS.count()}>
      {rows.query.value ? `${rows.found.value.length} found` : `${rows.given.picked.length} named`}
    </span>
  </label>
)

/**
 * One row, a pointer or a check, the value's name fitted whole to the row, a
 * drawn bar for a number, and a mark on the value the option rests at.
 */
function row(rows: Rows, reading: Reading): VNode {
  const picked  = rows.given.picked.includes(reading.value)
  const pointed = rows.pointed.value === reading.value
  const parts   = PARTS({ bars: rows.given.bars, mark: picked ? 'check' : pointed ? 'aim' : undefined, picked })
  return (
    <button
      aria-selected={picked}
      class={SLOTS.row()}
      data-pointed={flag(pointed)}
      data-value={reading.value}
      id={`${rows.id}-${reading.value}`}
      onClick={() => rows.told.pick(reading.value)}
      onFocus={() => rows.point(reading.value)}
      onMousedown={(event: MouseEvent) => {
        if (rows.given.noun) event.preventDefault()
      }}
      onPointerenter={() => rows.point(reading.value)}
      role='option'
      tabindex={-1}
      type='button'
    >
      <span aria-hidden='true' class={parts.mark()} />
      {withDirectives(<span class={parts.name()} />, [[vFit, { last: true, marks: rows.marks.value, readings: reading.names }]])}
      {rows.given.bars
        ? (
          <span aria-hidden='true' class={SLOTS.bar()}>
            <i class={SLOTS.reach()} style={{ width: `${(share(reading.value, rows.given.readings) * 100).toFixed(1)}%` }} />
          </span>
        )
        : null}
      {reading.value === rows.given.fallback ? <span class={SLOTS.fallback()}>default</span> : null}
    </button>
  )
}

/**
 * The rows, beneath the search row where there is one, above the foot that
 * reads the pointed row in full, or the picked one, or the option's own help.
 */
function picker(rows: Rows): VNode {
  const { given } = rows
  const read      = given.readings.find(reading =>
    reading.value === (rows.pointed.value ?? (given.noun ? null : given.picked[0])))
  return (
    <div class={SLOTS.base()} onKeydown={(event: KeyboardEvent) => rows.keyed(event)}>
      {given.noun ? finder(rows) : null}
      <div
        aria-label={given.label}
        aria-multiselectable={given.noun ? 'true' : undefined}
        class={PARTS({ searched: given.noun !== null }).rows()}
        id={`${rows.id}-rows`}
        onPointerleave={() => rows.point(
          given.noun ? null : (document.activeElement as HTMLElement | null)?.dataset.value ?? null
        )}
        ref={rows.list}
        role='listbox'
      >
        {rows.found.value.length > 0
          ? rows.found.value.map(reading => row(rows, reading))
          : [<p class={SLOTS.none()}>{`No ${given.noun ?? 'value'} matches “${rows.query.value}”.`}</p>]}
      </div>
      {withDirectives(<p aria-hidden='true' class={SLOTS.foot()} />, [
        [vFit, { readings: read ? [...read.readings, ''] : [given.help] }]
      ])}
    </div>
  )
}

/**
 * The rows a reader picks a value from, each naming its value the way a reader
 * knows it and reading it in full at the foot while it is pointed at. Where
 * `noun` names what the rows are, a search row above them narrows them to the
 * ones every word typed appears in, and a reader names as many as they want.
 */
export const CommandPicker = defineComponent({
  name: 'CommandPicker',

  props: {
    bars     : { default: false, type: Boolean },
    fallback : { default: null, type: String as PropType<string | null> },
    focus    : { default: true, type: Boolean },
    help     : { required: true, type: String },
    label    : { required: true, type: String },
    noun     : { default: null, type: String as PropType<string | null> },
    picked   : { required: true, type: Array as PropType<readonly string[]> },
    readings : { required: true, type: Array as PropType<readonly Reading[]> }
  },

  emits: {
    pick  : (value: string) => typeof value === 'string',
    point : (value: string | null) => value === null || typeof value === 'string'
  },

  setup(props, { emit }) {
    const rows = new Rows(props, { pick: value => emit('pick', value), point: value => emit('point', value) })
    onMounted(() => {
      const first = rows.row(props.picked[0] ?? '')
        ?? rows.list.value?.querySelector<HTMLElement>('[role="option"]')
      if (!props.focus) return
      if (props.noun) rows.search.value?.focus()
      else first?.focus()
    })
    return (): VNode => picker(rows)
  }
})
