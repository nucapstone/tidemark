import * as combobox                                                            from '@zag-js/combobox'
import { type ComputedRef, type MaybeRefOrGetter, type Ref, computed, toValue } from 'vue'

import { unlabelled, useConnected } from './machine.ts'

/**
 * How a combobox reads its items, controls its open and query state, and
 * answers highlights and picks.
 */
export interface ComboboxOptions<T> {
  closeOnSelect?     : boolean
  escape?            : boolean
  homeEnd?           : boolean
  ids?               : combobox.ElementIds
  inputBehavior?     : 'autohighlight' | 'autocomplete' | 'none'
  inputValue?        : Ref<string>
  itemLabel          : (item: T) => string
  itemValue          : (item: T) => string
  loopFocus?         : boolean
  multiple?          : boolean
  onHighlight?       : (value: string | null) => void
  onInput?           : (value: string) => void
  onOpenChange?      : (open: boolean) => void
  onSelect?          : (value: string, values: readonly string[]) => void
  open?              : MaybeRefOrGetter<boolean>
  placeholder?       : string
  selectionBehavior? : 'clear' | 'preserve' | 'replace'
  value              : MaybeRefOrGetter<readonly string[]>
}

/**
 * A filterable listbox and combobox on Zag.js's `combobox` machine, managing
 * `role='combobox'`, `role='listbox'`, `role='option'`, `aria-activedescendant`,
 * `aria-selected`, `aria-multiselectable`, and keyboard navigation across
 * options while reporting live highlight changes and selections.
 *
 * Args:
 *   items   : The items currently shown in the listbox.
 *   options : How items map to labels and values, current selection, optional
 *     query input, and callbacks for highlights and picks.
 */
export class Combobox<T> {
  readonly #api        : ComputedRef<combobox.Api>
  readonly #collection : ComputedRef<ReturnType<typeof combobox.collection<T>>>
  readonly #escape     : boolean
  readonly #homeEnd    : boolean
  readonly #items      : MaybeRefOrGetter<readonly T[]>
  readonly #itemValue  : (item: T) => string
  readonly #value      : MaybeRefOrGetter<readonly string[]>

  constructor(items: MaybeRefOrGetter<readonly T[]>, options: ComboboxOptions<T>) {
    this.#escape     = options.escape ?? true
    this.#homeEnd    = options.homeEnd ?? true
    this.#items      = items
    this.#itemValue  = options.itemValue
    this.#value      = options.value
    this.#collection = computed(() => combobox.collection({
      itemToString : options.itemLabel,
      itemToValue  : options.itemValue,
      items        : [...toValue(this.#items)]
    }))
    this.#api = useConnected(combobox.machine, combobox.connect, () => ({
      closeOnSelect      : options.closeOnSelect ?? false,
      collection         : this.#collection.value,
      ids                : options.ids,
      inputBehavior      : options.inputBehavior ?? 'none',
      inputValue         : options.inputValue?.value,
      loopFocus          : options.loopFocus ?? false,
      multiple           : options.multiple ?? false,
      onHighlightChange  : ({ highlightedValue }: combobox.HighlightChangeDetails) => {
        options.onHighlight?.(highlightedValue)
      },
      onInputValueChange : ({ inputValue }: combobox.InputValueChangeDetails) => {
        if (options.inputValue) options.inputValue.value = inputValue
        options.onInput?.(inputValue)
      },
      onOpenChange       : ({ open }: combobox.OpenChangeDetails) => {
        options.onOpenChange?.(open)
      },
      onSelect           : ({ itemValue, value }: combobox.SelectionDetails) => {
        options.onSelect?.(itemValue, value)
      },
      open               : toValue(options.open) ?? true,
      placeholder        : options.placeholder,
      selectionBehavior  : options.selectionBehavior ?? 'preserve',
      value              : [...toValue(this.#value)]
    }))
  }

  /**
   * The value of the option currently highlighted, or null when none is.
   */
  get highlighted(): string | null {
    return this.#api.value.highlightedValue
  }

  /**
   * What the combobox search `<input>` takes, pointing `aria-controls` at the
   * rendered listbox alone rather than Zag's unrendered content wrapper.
   */
  get input() {
    const props     = this.#api.value.getInputProps() as Record<string, unknown>
    const onKeydown = props.onKeydown as ((event: KeyboardEvent) => void) | undefined
    return {
      ...props,
      'aria-controls': this.#api.value.getListProps().id,
      onKeydown      : (event: KeyboardEvent) => {
        if (!this.#homeEnd && (event.key === 'Home' || event.key === 'End')) return
        if (!this.#escape && event.key === 'Escape') return
        onKeydown?.(event)
      }
    }
  }

  /**
   * What the `<label>` naming the search input takes.
   */
  get label() {
    return this.#api.value.getLabelProps()
  }

  /**
   * What the listbox element holding the options takes, leaving out the
   * `aria-labelledby` pointing at a label a widget without a search row does
   * not draw.
   */
  get list() {
    return unlabelled(this.#api.value.getListProps())
  }

  /**
   * What the root element wrapping the combobox takes.
   */
  get root() {
    return this.#api.value.getRootProps()
  }

  /**
   * Moves the keyboard's focus to the search input.
   */
  focusInput(): void {
    this.#api.value.focus()
  }

  /**
   * Moves the keyboard's focus to the option holding `value`, falling back to
   * the first selected option or the first option in the list.
   */
  focusOption(value?: string): boolean {
    const target = value ?? toValue(this.#value)[0] ?? this.#collection.value.firstValue
    if (!target || typeof document === 'undefined') return false
    const item = toValue(this.#items).find(each => this.#itemValue(each) === target)
    if (!item) return false
    const id = this.#api.value.getItemProps({ item }).id
    const el = id ? document.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null
    if (!el) return false
    el.focus()
    return true
  }

  /**
   * Highlights the option holding `value`, or clears the highlight for null.
   */
  highlight(value: string | null): void {
    if (value === null) this.#api.value.clearHighlightValue()
    else this.#api.value.setHighlightValue(value)
  }

  /**
   * What one option element takes from the machine, highlighting on pointer
   * enter as well as pointer move.
   */
  item(item: T) {
    const value = this.#itemValue(item)
    const props = this.#api.value.getItemProps({ item }) as Record<string, unknown>
    return {
      ...props,
      onPointerenter: () => { this.highlight(value) }
    }
  }

  /**
   * Moves highlight and focus across options in a listbox without a search
   * input on ArrowDown, ArrowUp, Home, or End.
   */
  move(key: string): string | null {
    const collection = this.#collection.value
    const from       = this.highlighted ?? toValue(this.#value)[0] ?? null
    let next: string | null = null
    if (key === 'Home') next = collection.firstValue
    else if (key === 'End') next = collection.lastValue
    else if (key === 'ArrowDown') next = from ? (collection.getNextValue(from) ?? collection.lastValue) : collection.firstValue
    else if (key === 'ArrowUp') next = from ? (collection.getPreviousValue(from) ?? collection.firstValue) : collection.lastValue
    else return null
    if (!next) return null
    this.highlight(next)
    const item = toValue(this.#items).find(each => this.#itemValue(each) === next)
    const id   = item ? this.#api.value.getItemProps({ item }).id : undefined
    const el   = id && typeof document !== 'undefined' ? document.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null
    el?.scrollIntoView?.({ block: 'nearest' })
    el?.focus()
    return next
  }

  /**
   * The machine's state for `item`: whether it is selected, highlighted, or
   * disabled.
   */
  state(item: T): combobox.ItemState {
    return this.#api.value.getItemState({ item })
  }
}
