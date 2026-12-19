import * as dialog                  from '@zag-js/dialog'
import { type ComputedRef, type Ref } from 'vue'

import { useConnected } from './machine.ts'

/**
 * How a dialog labels itself, traps focus, locks scroll, and handles dismissal.
 */
export interface DialogOptions {
  ariaLabel?              : string
  closeOnEscape?          : boolean
  closeOnInteractOutside? : boolean
  finalFocusEl?           : () => HTMLElement | null
  initialFocusEl?         : () => HTMLElement | null
  modal?                  : boolean
  preventScroll?          : boolean
  restoreFocus?           : boolean
  role?                   : 'alertdialog' | 'dialog'
  trapFocus?              : boolean
}

/**
 * A modal or non-modal dialog on Zag.js's `dialog` machine, providing
 * `role='dialog'`, `aria-modal`, focus trapping, scroll lock, Escape and
 * outside-press dismissal, and focus restoration to its trigger.
 *
 * Args:
 *   open    : Whether the dialog stands open, which the machine writes back.
 *   options : Accessibility label, dismissal rules, and focus-trap behavior.
 */
export class Dialog {
  readonly #api  : ComputedRef<dialog.Api>
  readonly #open : Ref<boolean>

  constructor(open: Ref<boolean>, options: DialogOptions = {}) {
    this.#open = open
    this.#api  = useConnected(dialog.machine, dialog.connect, () => ({
      'aria-label'           : options.ariaLabel,
      closeOnEscape          : options.closeOnEscape ?? true,
      closeOnInteractOutside : options.closeOnInteractOutside ?? true,
      finalFocusEl           : options.finalFocusEl,
      initialFocusEl         : options.initialFocusEl,
      modal                  : options.modal ?? true,
      onOpenChange           : (details: dialog.OpenChangeDetails) => { this.#open.value = details.open },
      open                   : this.#open.value,
      preventScroll          : options.preventScroll ?? true,
      restoreFocus           : options.restoreFocus ?? true,
      role                   : options.role ?? 'dialog',
      trapFocus              : options.trapFocus ?? true
    }))
  }

  /**
   * What the close button inside the dialog takes.
   */
  get close() {
    return this.#api.value.getCloseTriggerProps()
  }

  /**
   * Whether the dialog currently stands open.
   */
  get open(): boolean {
    return this.#api.value.open
  }

  /**
   * What the dialog's title element takes.
   */
  get title() {
    return this.#api.value.getTitleProps()
  }

  /**
   * What the button opening the dialog takes.
   */
  get trigger() {
    return this.#api.value.getTriggerProps()
  }

  /**
   * What the backdrop behind the dialog takes, omitting `hidden` when
   * `keepMounted` holds so transition animations keep it mounted.
   */
  backdrop(keepMounted = false) {
    const props = this.#api.value.getBackdropProps()
    if (!keepMounted) return props
    const { hidden: _, ...kept } = props
    return kept
  }

  /**
   * What the dialog content container takes, omitting `hidden` when
   * `keepMounted` holds.
   */
  content(keepMounted = false) {
    const props = this.#api.value.getContentProps()
    if (!keepMounted) return props
    const { hidden: _, ...kept } = props
    return kept
  }

  /**
   * Opens or closes the dialog programmatically.
   */
  setOpen(open: boolean): void {
    this.#api.value.setOpen(open)
  }
}
