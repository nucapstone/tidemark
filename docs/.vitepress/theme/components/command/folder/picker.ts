import type { PropType, VNode } from 'vue'
import { computed, defineComponent, h, onMounted, ref, useId, withDirectives } from 'vue'

import { type Reading, matches } from '../../../../lib/shared/command/readings.ts'
import { vFit }                  from '../../../controls/fitting.ts'

/**
 * What the rows tell the panel, the value a reader picks and the one they point
 * at, which is nothing once they point away.
 */
interface Told {
  pick  : (value: string) => void
  point : (value: string | null) => void
}

/**
 * What the rows are given, as `CommandPicker` declares it.
 */
interface Given {
  bars     : boolean
  fallback : string | null
  focus    : boolean
  help     : string
  label    : string
  noun     : string | null
  picked   : readonly string[]
  readings : readonly Reading[]
}

const MOVES: Readonly<Partial<Record<string, number>>> = {
  ArrowDown : 1,
  ArrowUp   : -1,
  End       : Infinity,
  Home      : -Infinity
}

/**
 * The rows a reader points along and picks from, meaning the words typed into
 * the search row, the rows those words leave, and the row pointed at.
 */
class Rows {
  readonly given   : Given
  readonly id      = useId()
  readonly list    = ref<HTMLElement>()
  readonly pointed = ref<string | null>(null)
  readonly query   = ref('')
  readonly search  = ref<HTMLInputElement>()
  readonly told    : Told

  readonly found = computed(() => this.given.readings.filter(reading => matches(reading, this.query.value)))
  readonly marks = computed(() => this.query.value.split(/\s+/u).filter(Boolean))

  constructor(given: Given, told: Told) {
    this.given = given
    this.told  = told
  }

  /**
   * Moves the pointer `by` rows along the rows the search leaves, keeping the
   * caret in the search row where there is one.
   */
  aim(by: number): void {
    const values = this.found.value.map(reading => reading.value)
    const from   = this.pointed.value ? values.indexOf(this.pointed.value) : -1
    const next   = values[Math.max(0, Math.min(values.length - 1, from + by))]
    if (next === undefined) return
    this.point(next)
    this.row(next)?.scrollIntoView({ block: 'nearest' })
    if (!this.given.noun) this.row(next)?.focus()
  }

  /**
   * Answers a key pressed inside the rows, arrows moving along them, and in the
   * search row Enter naming the row pointed at and Backspace on an empty search
   * dropping the last word named.
   */
  keyed(event: KeyboardEvent): void {
    const move = MOVES[event.key]
    if (move !== undefined && !(this.given.noun && Math.abs(move) === Infinity)) {
      event.preventDefault()
      this.aim(move)
    }
    if (!this.given.noun) return
    const dropped = event.key === 'Backspace' && !this.query.value && !event.repeat
      ? this.given.picked.at(-1)
      : undefined
    const picked = event.key === 'Enter' ? this.pointed.value : dropped
    if (!picked) return
    event.preventDefault()
    this.told.pick(picked)
  }

  /**
   * Points at the row holding `value`, or at none, and tells the panel so it
   * previews the value in the line.
   */
  point(value: string | null): void {
    this.pointed.value = value
    this.told.point(value)
  }

  /**
   * The row holding `value`, where the search leaves it among the rows.
   */
  row(value: string): HTMLElement | null {
    return this.list.value?.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`) ?? null
  }
}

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
const finder = (rows: Rows): VNode => h('label', { class: 'tm-command-picker-find' }, [
  h('span', { class: 'tm-caps' }, 'find'),
  h('input', {
    'aria-activedescendant' : rows.pointed.value ? `${rows.id}-${rows.pointed.value}` : undefined,
    'aria-autocomplete'     : 'list',
    'aria-controls'         : `${rows.id}-rows`,
    'aria-expanded'         : 'true',
    'aria-label'            : `Find a ${rows.given.noun}`,
    'autocomplete'          : 'off',
    'class'                 : 'tm-command-picker-query',
    'onInput'               : (event: Event) => {
      rows.query.value = (event.target as HTMLInputElement).value
      rows.point(rows.found.value[0]?.value ?? null)
    },
    'placeholder'           : `find a ${rows.given.noun}`,
    'ref'                   : rows.search,
    'role'                  : 'combobox',
    'spellcheck'            : 'false',
    'type'                  : 'text',
    'value'                 : rows.query.value
  }),
  h('span', { class: 'tm-command-picker-count' }, rows.query.value
    ? `${rows.found.value.length} found`
    : `${rows.given.picked.length} named`)
])

/**
 * One row, a pointer or a check, the value's name fitted whole to the row, a
 * drawn bar for a number, and a mark on the value the option rests at.
 */
const row = (rows: Rows, reading: Reading): VNode => h('button', {
  'aria-selected'  : String(rows.given.picked.includes(reading.value)),
  'class'          : ['tm-command-picker-row', { 'tm-command-picker-pointed': rows.pointed.value === reading.value }],
  'data-value'     : reading.value,
  'id'             : `${rows.id}-${reading.value}`,
  'onClick'        : () => rows.told.pick(reading.value),
  'onFocus'        : () => rows.point(reading.value),
  'onMousedown'    : (event: MouseEvent) => {
    if (rows.given.noun) event.preventDefault()
  },
  'onPointerenter' : () => rows.point(reading.value),
  'role'           : 'option',
  'tabindex'       : -1,
  'type'           : 'button'
}, [
  h('span', { 'aria-hidden': 'true', 'class': 'tm-command-picker-mark' }),
  withDirectives(
    h('span', { class: 'tm-command-picker-name' }),
    [[vFit, { last: true, marks: rows.marks.value, readings: reading.names }]]
  ),
  rows.given.bars ? h('span', { 'aria-hidden': 'true', 'class': 'tm-command-picker-bar' }, [
    h('i', { style: { width: `${(share(reading.value, rows.given.readings) * 100).toFixed(1)}%` } })
  ]) : null,
  reading.value === rows.given.fallback ? h('span', { class: 'tm-caps tm-command-picker-default' }, 'default') : null
])

/**
 * The rows, beneath the search row where there is one, above the foot that
 * reads the pointed row in full, or the picked one, or the option's own help.
 */
function picker(rows: Rows): VNode {
  const { given } = rows
  const read      = given.readings.find(reading =>
    reading.value === (rows.pointed.value ?? (given.noun ? null : given.picked[0])))
  return h('div', {
    class     : ['tm-command-picker', { 'tm-command-picker-searched': given.noun }],
    onKeydown : (event: KeyboardEvent) => rows.keyed(event)
  }, [
    given.noun ? finder(rows) : null,
    h('div', {
      'aria-label'           : given.label,
      'aria-multiselectable' : given.noun ? 'true' : undefined,
      'class'                : 'tm-command-picker-rows',
      'id'                   : `${rows.id}-rows`,
      'onPointerleave'       : () => rows.point(
        given.noun ? null : (document.activeElement as HTMLElement | null)?.dataset.value ?? null
      ),
      'ref'                  : rows.list,
      'role'                 : 'listbox'
    }, rows.found.value.length > 0
      ? rows.found.value.map(reading => row(rows, reading))
      : [h('p', { class: 'tm-command-picker-none' },
        `No ${given.noun ?? 'value'} matches “${rows.query.value}”.`)]),
    withDirectives(h('p', { 'aria-hidden': 'true', 'class': 'tm-command-picker-foot' }), [
      [vFit, { readings: read ? [...read.readings, ''] : [given.help] }]
    ])
  ])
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
