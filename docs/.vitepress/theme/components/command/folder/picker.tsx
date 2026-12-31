import { vFit } from '@tidemark/kit/chrome'
import { Combobox } from '@tidemark/kit/controls'
import { flag } from '@tidemark/kit/drawing'
import { tv } from 'tailwind-variants/lite'
import {
  type PropType,
  type VNode,
  computed,
  defineComponent,
  mergeProps,
  onMounted,
  onUnmounted,
  ref,
  useId,
  withDirectives
} from 'vue'

import { type Reading, matches } from '../../../../lib/shared/command/readings.ts'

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
    bar: 'h-4 w-96 flex-none rounded-2 wash-ink/8',
    base: 'box-border flex h-full flex-col px-4 pt-10 pb-8',
    caps: 'caps text-hue-ink',
    count: 'flex-none font-numerals text-11 leading-1 text-quiet',
    fallback: 'ml-auto flex-none rounded-3 px-5 py-3 caps text-8.96 text-quiet ringed-hue-ink/30',
    find: 'mt-0 mr-12 mb-4 ml-20 flex h-28 flex-none items-baseline gap-10 border-b edge-hue-ink/18',
    mark: 'w-12 flex-none text-center font-numerals text-12/1 font-700 text-hue-ink',
    none: 'm-0 px-20 py-4 font-text text-14 leading-20 text-quiet italic',
    reach: 'block h-full rounded-2 bg-hue',
    rows: 'flex-none scrollbar-thin overflow-y-auto overscroll-contain',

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
    bars: { false: { name: 'flex-auto' }, true: { name: 'w-em-4.5 flex-none text-right' } },
    mark: { aim: { mark: 'before:content-aim' }, check: { mark: 'before:content-check' } },
    picked: { true: { name: 'text-hue-ink' } },
    searched: { false: { rows: 'h-140' }, true: { rows: 'h-112' } }
  }
})

const SLOTS = PARTS()

/**
 * How far along its bar a number's row reads, which is its share of the
 * largest value, or on a logarithmic scale where the values span more than
 * twelve times over, so the small presets still read apart.
 */
function share(value: string, readings: readonly Reading[]): number {
  const values = readings.map(reading => Number(reading.value))
  const [least, most] = [Math.min(...values), Math.max(...values)]
  return most / least > 12 ? Math.log(Number(value) / (least / 2)) / Math.log(most / (least / 2)) : Number(value) / most
}

interface PickerProps {
  bars: boolean
  fallback: string | null
  focus: boolean
  help: string
  label: string
  noun: string | null
  picked: readonly string[]
  readings: readonly Reading[]
  register?: (focus: (() => void) | null) => void
}

/**
 * The search row above a list of words, keeping the caret while arrows move
 * the active descendant.
 */
const finder = (box: Combobox<Reading>, props: PickerProps, query: string, foundCount: number): VNode => (
  <label class={SLOTS.find()}>
    <span class={SLOTS.caps()}>find</span>
    <input {...box.input} aria-label={`Find a ${props.noun}`} class={SLOTS.query()} />
    <span class={SLOTS.count()}>{query ? `${foundCount} found` : `${props.picked.length} named`}</span>
  </label>
)

/**
 * One option row inside the picker listbox.
 */
function optionRow(box: Combobox<Reading>, props: PickerProps, reading: Reading, marks: readonly string[]): VNode {
  const state = box.state(reading)
  const item = { ...box.item(reading), onPointerleave: undefined }
  const parts = PARTS({
    bars: props.bars,
    mark: state.selected ? 'check' : state.highlighted ? 'aim' : undefined,
    picked: state.selected
  })
  return (
    <button
      {...mergeProps(item, {
        class: SLOTS.row(),
        'data-pointed': flag(state.highlighted),
        onFocus: () => {
          box.highlight(reading.value)
        },
        onMousedown: (event: MouseEvent) => {
          if (props.noun) event.preventDefault()
        },
        type: 'button'
      })}
    >
      <span aria-hidden='true' class={parts.mark()} />
      {withDirectives(<span class={parts.name()} />, [[vFit, { last: true, marks, readings: reading.names }]])}
      {props.bars ? (
        <span aria-hidden='true' class={SLOTS.bar()}>
          <i class={SLOTS.reach()} style={{ width: `${(share(reading.value, props.readings) * 100).toFixed(1)}%` }} />
        </span>
      ) : null}
      {reading.value === props.fallback ? <span class={SLOTS.fallback()}>default</span> : null}
    </button>
  )
}

function usePickerFocus(props: PickerProps, box: Combobox<Reading>): void {
  onMounted(() => {
    props.register?.(() => {
      box.focusOption()
    })
    if (props.focus && props.noun) box.focusInput()
    else if (props.focus) box.focusOption()
  })
  onUnmounted(() => {
    props.register?.(null)
  })
}

/**
 * Wires the combobox, query state, keyboard shortcuts, and pointer-leave
 * fallback for `CommandPicker`.
 */
function usePicker(props: PickerProps, pick: (value: string) => void, point: (value: string | null) => void) {
  const id = useId()
  const query = ref('')
  const found = computed(() => props.readings.filter(reading => matches(reading, query.value)))
  const marks = computed(() => query.value.split(/\s+/u).filter(Boolean))
  const box = new Combobox(found, {
    escape: false,
    homeEnd: props.noun === null,
    ids: { item: value => `${id}-${value}` },
    inputValue: query,
    itemLabel: reading => reading.names[0] ?? reading.value,
    itemValue: reading => reading.value,
    multiple: props.noun !== null,
    onHighlight: point,
    onInput: () => {
      preview(found.value[0]?.value ?? null)
    },
    onSelect: pick,
    open: true,
    placeholder: props.noun ? `find a ${props.noun}` : undefined,
    value: () => props.picked
  })
  const preview = (value: string | null): void => {
    // An empty search still clears the preview when no highlight changed.
    if (value === null && box.highlighted === null) point(null)
    else box.highlight(value)
  }
  const keyed = (event: KeyboardEvent): void => {
    if (!props.noun) {
      if (box.move(event.key) !== null) event.preventDefault()
      return
    }
    const dropped = event.key === 'Backspace' && !query.value && !event.repeat ? props.picked.at(-1) : undefined
    if (dropped) {
      event.preventDefault()
      pick(dropped)
    }
  }
  const left = (): void => {
    const fallback = props.noun ? null : ((document.activeElement as HTMLElement | null)?.dataset.value ?? null)
    preview(fallback)
  }
  usePickerFocus(props, box)
  return { box, found, keyed, left, marks, query }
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
    bars: { default: false, type: Boolean },
    fallback: { default: null, type: String as PropType<string | null> },
    focus: { default: true, type: Boolean },
    help: { required: true, type: String },
    label: { required: true, type: String },
    noun: { default: null, type: String as PropType<string | null> },
    picked: { required: true, type: Array as PropType<readonly string[]> },
    readings: { required: true, type: Array as PropType<readonly Reading[]> },
    register: { default: undefined, type: Function as PropType<((focus: (() => void) | null) => void) | undefined> }
  },

  emits: {
    pick: (value: string) => typeof value === 'string',
    point: (value: string | null) => value === null || typeof value === 'string'
  },

  setup(props, { emit }) {
    const { box, found, keyed, left, marks, query } = usePicker(
      props,
      value => emit('pick', value),
      value => emit('point', value)
    )
    return (): VNode => {
      const read = props.readings.find(
        reading => reading.value === (box.highlighted ?? (props.noun ? null : props.picked[0]))
      )
      return (
        <div {...box.root} class={SLOTS.base()} onKeydown={keyed}>
          {props.noun ? finder(box, props, query.value, found.value.length) : null}
          <div
            {...box.list}
            aria-label={props.label}
            class={PARTS({ searched: props.noun !== null }).rows()}
            onPointerleave={left}
          >
            {found.value.length > 0
              ? found.value.map(reading => optionRow(box, props, reading, marks.value))
              : [<p class={SLOTS.none()}>{`No ${props.noun ?? 'value'} matches “${query.value}”.`}</p>]}
          </div>
          {withDirectives(<p aria-hidden='true' class={SLOTS.foot()} />, [
            [vFit, { readings: read ? [...read.readings, ''] : [props.help] }]
          ])}
        </div>
      )
    }
  }
})
