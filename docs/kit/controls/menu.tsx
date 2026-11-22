import * as select        from '@zag-js/select'
import type { PropTypes } from '@zag-js/vue'
import { type PropType, type VNode, computed, defineComponent } from 'vue'

import { unlabelled, useConnected } from './machine.ts'

/**
 * One option a menu offers, meaning the key it writes back, the words it reads
 * under, the mark set before them as SVG markup, and the hue that tints its
 * row and the chip once it is picked. Where the words run long, `title` and
 * `detail` split them in two, the title in the display face and the detail in
 * small capitals, beneath it on the chip and at a row's far end. The option a
 * chip shows while nothing listed is picked can set `prompt`, set in place of
 * its words in the muted text color.
 */
export interface Offered {
  hue     : string
  key     : string
  label   : string
  mark    : string
  detail? : string
  prompt? : string
  title?  : string
}

/**
 * The options a menu lists under one heading.
 */
export interface Offering {
  label   : string
  options : readonly Offered[]
}

/**
 * The caret the chip carries, which turns over while the list is open.
 */
const caret = (): VNode => (
  <svg aria-hidden='true' class='tm-menu-caret' viewBox='0 0 10 10'>
    <path d='M1.5 3.5 5 7l3.5-3.5' />
  </svg>
)

/**
 * Scrolls the list holding `row` so the row shows below the heading that
 * sticks to the list's top, to the list's middle where `centered`, or only as
 * far as brings it into view otherwise.
 */
function reveal(row: HTMLElement | null, centered: boolean): void {
  const list = row?.closest<HTMLElement>('.tm-menu-list')
  if (!row || !list) return
  const head   = list.querySelector<HTMLElement>('.tm-menu-group')?.offsetHeight ?? 0
  const bottom = row.offsetTop + row.offsetHeight
  if (centered) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2
  else if (row.offsetTop - head < list.scrollTop) list.scrollTop = row.offsetTop - head
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
}

/**
 * What a menu's machine hands each part it lays out.
 */
type Api = select.Api<PropTypes, Offered>

/**
 * The classes a widget dresses the parts of a menu in beside the menu's own,
 * meaning the chip, the name it reads under, the mark, the title, and the
 * detail of the chip and of every row, and the panel, each heading, and each
 * row of the list.
 */
type Dressing = Partial<Record<'chip' | 'detail' | 'group' | 'mark' | 'name' | 'option' | 'panel' | 'title', string>>

/**
 * An option's title beside the detail under it, where it carries one, which
 * the chip and the option's row both set.
 */
const worded = (offered: Offered, dressed: Dressing): VNode[] => [
  <span class={['tm-menu-title', dressed.title]}>{offered.title ?? offered.label}</span>,
  ...offered.detail ? [<span class={['caps', 'tm-menu-detail', dressed.detail]}>{offered.detail}</span>] : []
]

/**
 * The chip naming the option `picked`, read out before the list's `label`,
 * which opens the list.
 */
function chipOf(api: Api, picked: Offered, label: string, dressed: Dressing): VNode {
  const chip = unlabelled(api.getTriggerProps())
  return (
    <button {...chip} aria-label={`${picked.label}, ${label}`} class={['tm-menu-chip', dressed.chip]}
      style={{ '--tm-hue': picked.hue }}>
      <span aria-hidden='true' class={['tm-menu-mark', dressed.mark]} innerHTML={picked.mark} />
      <span class={['tm-menu-name', dressed.name]} key={picked.key}>
        {picked.prompt
          ? <span class={['tm-menu-title', 'tm-menu-prompt', dressed.title]}>{picked.prompt}</span>
          : worded(picked, dressed)}
      </span>
      {caret()}
    </button>
  )
}

/**
 * One option's row, which the pointer reaches by resting on it, keeping it
 * reached once the pointer leaves, and picks by pressing it.
 */
const optionOf = (api: Api, offered: Offered, dressed: Dressing): VNode => (
  <div {...api.getItemProps({ item: offered, persistFocus: true })}
    aria-label={offered.label} class={['tm-menu-option', dressed.option]} key={offered.key}
    style={{ '--tm-hue': offered.hue }}>
    <span aria-hidden='true' class={['tm-menu-mark', dressed.mark]} innerHTML={offered.mark} />
    {worded(offered, dressed)}
  </div>
)

/**
 * The panel holding the list of every option under its headings, read out as
 * `label`, which stays on the page while it is shut but takes no focus and is
 * read out to no one.
 */
function panelOf(api: Api, groups: readonly Offering[], label: string, dressed: Dressing): VNode {
  const list                    = unlabelled(api.getListProps())
  const { hidden: _, ...panel } = api.getContentProps()
  return (
    <div {...panel} aria-hidden={api.open ? undefined : 'true'} class={['tm-menu-panel', dressed.panel]} inert={!api.open}>
      <div {...list} aria-label={label} class='tm-menu-list'>
        {groups.map((group, heading) => (
          <div {...api.getItemGroupProps({ id: String(heading) })} class='tm-menu-set'>
            <div {...api.getItemGroupLabelProps({ htmlFor: String(heading) })} class={['caps', 'tm-menu-group', dressed.group]}>
              {group.label}
            </div>
            {group.options.map(offered => optionOf(api, offered, dressed))}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * A chip naming the option picked, which opens a list of every option under
 * its headings, on Zag.js's `select` machine, and writes a new pick back as
 * `update:picked`. The chip opens the list on a press, on Enter or Space, and
 * on the up and down arrows, whereas Home, End, the left and right arrows, and
 * a letter pick an option from the shut chip as a native select does. While
 * the list is open, the arrow keys move through it, wrapping at either end,
 * Home and End reach the first option and the last, a letter reaches the next
 * option opening on it, Enter or Space picks the option reached, and Escape
 * closes the list back onto the chip, as does a press anywhere outside it.
 * Each option reached, by the keys or the pointer, is written as `preview` so
 * the widget can show it before it is picked, and the list closing writes
 * `preview` with nothing. While no listed option is picked, the chip shows
 * `unpicked`, or else the first option.
 *
 * Args:
 *   dressed  : The classes the widget dresses the menu's parts in.
 *   groups   : Every option, under the heading it is listed beneath.
 *   label    : What the list is read out as, after the chip's option.
 *   picked   : The key of the option picked.
 *   unpicked : What the chip shows while no option it lists is picked.
 */
export const Menu = defineComponent({
  emits : ['preview', 'update:picked'],
  name  : 'Menu',

  props: {
    dressed  : { default: () => ({}), type: Object as PropType<Dressing> },
    groups   : { required: true, type: Array as PropType<readonly Offering[]> },
    label    : { required: true, type: String },
    picked   : { required: true, type: String },
    unpicked : { type: Object as PropType<Offered> }
  },

  setup(props, { emit }) {
    const listed = computed(() => select.collection({
      itemToString : (offered: Offered) => offered.label,
      itemToValue  : (offered: Offered) => offered.key,
      items        : props.groups.flatMap(group => group.options)
    }))
    const api = useConnected(select.machine, select.connect, () => ({
      collection        : listed.value,
      loopFocus         : true,
      onHighlightChange : ({ highlightedValue }: select.HighlightChangeDetails) => {
        emit('preview', highlightedValue ?? undefined)
      },
      onValueChange   : ({ value }: select.ValueChangeDetails) => { emit('update:picked', value[0]) },
      scrollToIndexFn : ({ getElement, immediate }: select.ScrollToIndexDetails) => {
        reveal(getElement(), Boolean(immediate))
      },
      value: listed.value.has(props.picked) ? [props.picked] : []
    }))

    return (): VNode => {
      const all = listed.value
      return (
        <div {...api.value.getRootProps()} class='tm-menu'>
          {chipOf(api.value, all.find(props.picked) ?? props.unpicked ?? all.at(0)!, props.label, props.dressed)}
          {panelOf(api.value, props.groups, props.label, props.dressed)}
        </div>
      )
    }
  }
})
