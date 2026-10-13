import { onClickOutside } from '@vueuse/core'
import { type PropType, type VNode, defineComponent, h, nextTick, ref, useId } from 'vue'

/**
 * What a menu writes back, meaning the option a reader reaches, or nothing
 * once the list closes, as `preview`, and the option picked as
 * `update:picked`.
 */
type Emitted = (event: 'preview' | 'update:picked', key?: string) => void

/**
 * One option a menu offers, meaning the key it writes back, the words it reads
 * under, the mark set before them as SVG markup, and the class that tints its
 * row and the chip once it is picked. Where the words run long, `title` and
 * `detail` split them in two, the title in the display face and the detail in
 * small capitals, beneath it on the chip and at a row's far end. The option a
 * chip shows while nothing listed is picked can set `prompt`, set in place of
 * its words in the muted text color.
 */
export interface Offered {
  key     : string
  label   : string
  mark    : string
  tone    : string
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
 * Where the panel scrolls an option it makes active, meaning to its middle,
 * only as far as brings the option into view, or not at all where the pointer
 * made it active and already stands over it.
 */
type Scrolled = 'center' | 'near' | 'still'

/**
 * What a menu holds while a reader browses it, meaning whether the list is
 * open, the option the keys or the pointer have reached, and the row the page
 * laid out for each option, beside the moves that change them.
 */
class Browsing {
  readonly active = ref(0)
  readonly chip   = ref<HTMLElement>()
  readonly open   = ref(false)
  readonly panel  = ref<HTMLElement>()
  readonly rows   = new Map<number, HTMLElement>()

  readonly #emit    : Emitted
  readonly #options : () => readonly Offered[]
  readonly #picked  : () => string

  constructor(emit: Emitted, options: () => readonly Offered[], picked: () => string) {
    this.#emit    = emit
    this.#options = options
    this.#picked  = picked
  }

  /**
   * Makes the option at `at` the one reached, wrapping at either end, writes
   * it as the preview, and scrolls the panel as `scrolled` says.
   */
  activate(at: number, scrolled: Scrolled = 'near'): void {
    const all         = this.#options()
    this.active.value = (at + all.length) % all.length
    this.#emit('preview', all[this.active.value]!.key)
    void nextTick(() => { this.#reveal(scrolled) })
  }

  /**
   * Closes the list and writes `key` back as the pick.
   */
  choose(key: string): void {
    this.shut()
    this.#emit('update:picked', key)
  }

  /**
   * Answers a key pressed while the list holds the focus, moving through the
   * options, picking one, jumping to the next option opening on a letter, or
   * closing the list, and leaves every other key to the page.
   */
  pressed(event: KeyboardEvent): void {
    const all   = this.#options()
    const reach = (at: number): void => { this.activate(at) }
    const pick  = (): void => { this.choose(all[this.active.value]!.key) }
    const moves: Readonly<Record<string, () => void>> = {
      ' '       : pick,
      ArrowDown : () => { reach(this.active.value + 1) },
      ArrowUp   : () => { reach(this.active.value - 1) },
      End       : () => { reach(all.length - 1) },
      Enter     : pick,
      Escape    : () => { this.shut() },
      Home      : () => { reach(0) }
    }
    if (event.key === 'Tab') this.shut(false)
    const letter = /^[a-z]$/iu.test(event.key) ? event.key.toLowerCase() : ''
    const landed = letter ? lettered(this.active.value, letter, all) : undefined
    const move   = moves[event.key] ?? (landed === undefined ? undefined : () => { reach(landed) })
    if (!move) return
    event.preventDefault()
    move()
  }

  /**
   * Opens the list on the option picked, scrolled to its middle, and moves
   * the focus onto it.
   */
  show(): void {
    this.open.value = true
    this.activate(Math.max(this.#options().findIndex(option => option.key === this.#picked()), 0), 'center')
    void nextTick(() => { this.panel.value?.focus({ preventScroll: true }) })
  }

  /**
   * Closes the list, clears the preview, and hands the focus back to the
   * chip where `refocus` asks for it.
   */
  shut(refocus = true): void {
    if (!this.open.value) return
    this.open.value = false
    this.#emit('preview')
    if (refocus) this.chip.value?.focus({ preventScroll: true })
  }

  /**
   * Scrolls the panel so the option reached shows below the heading that
   * sticks to its top.
   */
  #reveal(scrolled: Scrolled): void {
    const row  = this.rows.get(this.active.value)
    const box  = this.panel.value
    const head = box?.querySelector<HTMLElement>('.tm-menu-group')?.offsetHeight ?? 0
    if (!row || !box || scrolled === 'still') return
    const bottom = row.offsetTop + row.offsetHeight
    if (scrolled === 'center') box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2
    else if (row.offsetTop - head < box.scrollTop) box.scrollTop = row.offsetTop - head
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight
  }
}

/**
 * The caret the chip carries, which turns over while the list is open.
 */
const caret = (): VNode => h('svg', {
  'aria-hidden' : 'true',
  'class'       : 'tm-menu-caret',
  'viewBox'     : '0 0 10 10'
}, [h('path', { d: 'M1.5 3.5 5 7l3.5-3.5' })])

/**
 * The chip naming the option picked, which opens the list, as does an arrow
 * key pressed on it.
 */
function chipOf(browsing: Browsing, id: string, label: string, picked: Offered): VNode {
  const toggled = (): void => {
    if (browsing.open.value) browsing.shut()
    else browsing.show()
  }
  return h('button', {
    'aria-controls' : id,
    'aria-expanded' : browsing.open.value,
    'aria-haspopup' : 'listbox',
    'aria-label'    : `${picked.label}, ${label}`,
    'class'         : ['tm-menu-chip', picked.tone],
    'onClick'       : toggled,
    'ref'           : browsing.chip,
    'type'          : 'button',
    'onKeydown'     : (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      browsing.show()
    }
  }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-menu-mark', 'innerHTML': picked.mark }),
    h('span', { class: 'tm-menu-name', key: picked.key }, picked.prompt
      ? [h('span', { class: 'tm-menu-title tm-menu-prompt' }, picked.prompt)]
      : [
        h('span', { class: 'tm-menu-title' }, picked.title ?? picked.label),
        picked.detail ? h('span', { class: 'tm-caps tm-menu-detail' }, picked.detail) : null
      ]),
    caret()
  ])
}

/**
 * The option that follows `from` among `options` and whose words open on the
 * letter a reader typed, wrapping past the last, so pressing one letter again
 * steps through every option it opens.
 */
function lettered(from: number, letter: string, options: readonly Offered[]): number | undefined {
  const ahead = [...options.keys()].map(step => (from + 1 + step) % options.length)
  return ahead.find(at => options[at]!.label.toLowerCase().startsWith(letter))
}

/**
 * One option's row, which the pointer reaches by resting on it and picks by
 * pressing it.
 */
function optionOf(at: number, browsing: Browsing, id: string, offered: Offered, picked: string): VNode {
  const lit = browsing.open.value && at === browsing.active.value
  return h('div', {
    'aria-label'     : offered.label,
    'aria-selected'  : offered.key === picked,
    'class'          : ['tm-menu-option', offered.tone, { 'tm-menu-active': lit }],
    'id'             : `${id}-${at}`,
    'onClick'        : () => { browsing.choose(offered.key) },
    'onPointerenter' : () => { browsing.activate(at, 'still') },
    'role'           : 'option',
    'ref'            : (element: unknown) => {
      if (element instanceof HTMLElement) browsing.rows.set(at, element)
      else browsing.rows.delete(at)
    }
  }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-menu-mark', 'innerHTML': offered.mark }),
    h('span', { class: 'tm-menu-title' }, offered.title ?? offered.label),
    offered.detail ? h('span', { class: 'tm-caps tm-menu-detail' }, offered.detail) : null
  ])
}

/**
 * The list of every option, each group under its heading, which stays on the
 * page while it is closed but takes no focus and is read out to no one.
 */
function panelOf(
  browsing : Browsing,
  groups   : readonly Offering[],
  id       : string,
  label    : string,
  picked   : string
): VNode {
  const open    = browsing.open.value
  const counts  = groups.map(group => group.options.length)
  const offsets = counts.map((_, heading) => counts.slice(0, heading).reduce((sum, count) => sum + count, 0))
  return h('div', {
    'aria-activedescendant' : open ? `${id}-${browsing.active.value}` : undefined,
    'aria-hidden'           : open ? undefined : 'true',
    'aria-label'            : label,
    'class'                 : ['tm-menu-panel', { 'tm-menu-open': open }],
    'id'                    : id,
    'inert'                 : !open,
    'onKeydown'             : (event: KeyboardEvent) => { browsing.pressed(event) },
    'ref'                   : browsing.panel,
    'role'                  : 'listbox',
    'tabindex'              : -1
  }, groups.map((group, heading) => h('div', {
    'aria-labelledby' : `${id}-group-${heading}`,
    'class'           : 'tm-menu-set',
    'role'            : 'group'
  }, [
    h('div', { class: 'tm-caps tm-menu-group', id: `${id}-group-${heading}` }, group.label),
    ...group.options.map((offered, place) =>
      optionOf(offsets[heading]! + place, browsing, id, offered, picked))
  ])))
}

/**
 * A chip naming the option picked, which opens a list of every option under
 * its headings and writes a new pick back as `update:picked`. While the list
 * is open, the arrow keys, Home, and End move through it, a letter moves to
 * the next option opening on it, Enter or Space picks the option reached, and
 * Escape closes the list back onto the chip, as does a press anywhere outside
 * it. Each option reached, by the keys or the pointer, is written as `preview`
 * so the widget can show it before it is picked, and the list closing writes
 * `preview` with nothing. While no listed option is picked, the chip shows
 * `unpicked`, or else the first option.
 */
export const Menu = defineComponent({
  emits : ['preview', 'update:picked'],
  name  : 'Menu',
  props : {
    groups   : { required: true, type: Array as PropType<readonly Offering[]> },
    label    : { required: true, type: String },
    picked   : { required: true, type: String },
    unpicked : { type: Object as PropType<Offered> }
  },

  setup(props, { emit }) {
    const id       = useId()
    const root     = ref<HTMLElement>()
    const options  = (): Offered[] => props.groups.flatMap(group => group.options)
    const browsing = new Browsing(emit, options, () => props.picked)
    onClickOutside(root, () => { browsing.shut(false) })
    return () => {
      const picked = options().find(option => option.key === props.picked) ?? props.unpicked ?? options()[0]!
      return h('div', { class: 'tm-menu', ref: root }, [
        chipOf(browsing, id, props.label, picked),
        panelOf(browsing, props.groups, id, props.label, props.picked)
      ])
    }
  }
})
