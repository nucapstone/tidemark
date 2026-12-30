import * as accordion from '@zag-js/accordion'
import { type ComputedRef, type Ref, nextTick } from 'vue'

import { landing } from './choice.tsx'
import { useConnected } from './machine.ts'

/**
 * How an accordion opens its items and moves focus between their triggers.
 */
export interface AccordionOptions {
  collapsible?: boolean
  ids?: accordion.ElementIds
  loopFocus?: boolean
  multiple?: boolean
  orientation?: 'horizontal' | 'vertical'
}

/**
 * A list of sections whose headers open and fold their panels on Zag.js's
 * `accordion` machine, which writes `aria-expanded`, `aria-controls`,
 * `aria-labelledby`, and `role='region'`. The arrow keys, Home, and End
 * move focus across triggers.
 *
 * Args:
 *   value   : The keys of the items currently open, which the accordion writes
 *     back as a reader opens or folds one.
 *   options : Whether items may all fold shut, whether several may stand open
 *     at once, whether arrow keys wrap at either end, and any element IDs the
 *     widget sets itself.
 */
export class Accordion {
  readonly #api: ComputedRef<accordion.Api>
  readonly #collapsible: boolean
  readonly #loopFocus: boolean
  readonly #multiple: boolean
  readonly #orientation: 'horizontal' | 'vertical'
  readonly #value: Ref<readonly string[]>

  constructor(value: Ref<readonly string[]>, options: AccordionOptions = {}) {
    this.#collapsible = options.collapsible ?? true
    this.#loopFocus = options.loopFocus ?? true
    this.#multiple = options.multiple ?? false
    this.#orientation = options.orientation ?? 'vertical'
    this.#value = value
    this.#api = useConnected(accordion.machine, accordion.connect, () => ({
      collapsible: this.#collapsible,
      ids: options.ids,
      multiple: this.#multiple,
      onValueChange: ({ value: next }: accordion.ValueChangeDetails) => {
        this.#value.value = next
      },
      orientation: this.#orientation,
      value: [...this.#value.value]
    }))
  }

  /**
   * What the element holding every item takes from the machine.
   */
  get root() {
    return this.#api.value.getRootProps()
  }

  /**
   * The keys of the items currently open.
   */
  get value(): readonly string[] {
    return this.#api.value.value
  }

  /**
   * What the panel for `key` takes, with `hidden` left off where `keepMounted`
   * holds so a widget animating its fold keeps the region drawn and marks it
   * `inert` instead.
   */
  content(key: string, keepMounted = false) {
    const props = this.#api.value.getItemContentProps({ value: key })
    if (!keepMounted) return props
    const { hidden: _, ...kept } = props
    return kept
  }

  /**
   * Moves the keyboard's focus to the trigger for `key` once drawn.
   */
  focus(key: string): void {
    const id = this.#api.value.getItemTriggerProps({ value: key }).id
    if (!id || typeof document === 'undefined') return
    void nextTick(() => {
      document.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus()
    })
  }

  /**
   * What the element wrapping `key`'s header and panel takes.
   */
  item(key: string) {
    return this.#api.value.getItemProps({ value: key })
  }

  /**
   * Whether `key` currently stands open.
   */
  opens(key: string): boolean {
    return this.#api.value.getItemState({ value: key }).expanded
  }

  /**
   * Opens `key`, or closes it where it is already open (and collapsible),
   * replacing any other open item in single-item mode.
   */
  toggle(key: string): void {
    const current = this.#api.value.value
    if (current.includes(key)) {
      if (this.#collapsible) this.#api.value.setValue(current.filter(each => each !== key))
      return
    }
    this.#api.value.setValue(this.#multiple ? [...current, key] : [key])
  }

  /**
   * What the button opening and folding `key` takes.
   */
  trigger(key: string) {
    const props = this.#api.value.getItemTriggerProps({ value: key }) as Record<string, unknown>
    const onClick = props.onClick as ((event: MouseEvent) => void) | undefined
    const onFocusin = props.onFocusin as ((event: FocusEvent) => void) | undefined
    return {
      ...props,
      onClick: (event: MouseEvent) => {
        if (this.#api.value.focusedValue !== key) onFocusin?.(event as unknown as FocusEvent)
        onClick?.(event)
      },
      onKeydown: (event: KeyboardEvent) => {
        this.#move(event)
      }
    }
  }

  #move(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const arrows = this.#orientation === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
    if (!arrows.includes(event.key) && event.key !== 'Home' && event.key !== 'End') return
    const button = event.currentTarget as HTMLElement
    const owner = button.dataset.accordionItemTrigger
    const root = button.closest(`[data-accordion-root="${CSS.escape(owner!)}"]`)
    if (!root) return
    const all = [...root.querySelectorAll<HTMLElement>('[data-accordion-item-trigger]:not(:disabled)')].filter(
      each => each.dataset.accordionItemTrigger === owner && !each.closest('[hidden], [inert]')
    )
    const at = all.indexOf(button)
    if (at < 0) return
    const next = landing(event.key, at, all.length, this.#loopFocus)
    if (next === undefined) return
    event.preventDefault()
    all[next]?.focus()
  }
}
