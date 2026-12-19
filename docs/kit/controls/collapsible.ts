import * as collapsible             from '@zag-js/collapsible'
import { type ComputedRef, type Ref } from 'vue'

import { useConnected } from './machine.ts'

/**
 * How a collapsible panel identifies its parts or disables itself.
 */
export interface CollapsibleOptions {
  disabled? : boolean
  ids?      : collapsible.ElementIds
}

/**
 * One disclosure control and the panel it opens and folds on Zag.js's
 * `collapsible` machine, wiring `aria-expanded`, `aria-controls`, and
 * `data-state` between trigger and content.
 *
 * Args:
 *   open    : Whether the panel stands open, which the machine writes back.
 *   options : Optional element IDs or disabled state.
 */
export class Collapsible {
  readonly #api  : ComputedRef<collapsible.Api>
  readonly #open : Ref<boolean>

  constructor(open: Ref<boolean>, options: CollapsibleOptions = {}) {
    this.#open = open
    this.#api  = useConnected(collapsible.machine, collapsible.connect, () => ({
      disabled     : options.disabled,
      ids          : options.ids,
      onOpenChange : ({ open: next }: collapsible.OpenChangeDetails) => { this.#open.value = next },
      open         : this.#open.value
    }))
  }

  /**
   * Whether the panel stands open.
   */
  get open(): boolean {
    return this.#api.value.open
  }

  /**
   * What the element holding trigger and panel takes.
   */
  get root() {
    return this.#api.value.getRootProps()
  }

  /**
   * What the button opening and folding the panel takes.
   */
  get trigger() {
    return {
      ...this.#api.value.getTriggerProps(),
      'aria-expanded': this.#api.value.open
    }
  }

  /**
   * What the panel takes, stripping inline size styles the machine sets by
   * default so the widget controls its own fold styling, and omitting `hidden`
   * when `keepMounted` holds.
   */
  content(keepMounted = false) {
    const { hidden, style: _, ...rest } = this.#api.value.getContentProps()
    return keepMounted ? rest : { ...rest, hidden }
  }

  /**
   * Opens or closes the panel programmatically.
   */
  setOpen(open: boolean): void {
    this.#api.value.setOpen(open)
  }
}
