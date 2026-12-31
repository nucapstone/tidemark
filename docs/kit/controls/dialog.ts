import * as dialog from '@zag-js/dialog'
import { type ComputedRef, type Ref } from 'vue'

import { useConnected } from './machine.ts'

/**
 * A dialog's label, modality, focus targets, and dismissal rules.
 */
export interface DialogOptions {
  ariaLabel?: string
  closeOnEscape?: boolean
  closeOnInteractOutside?: boolean
  finalFocusEl?: () => HTMLElement | null
  initialFocusEl?: () => HTMLElement | null
  /**
   * The default (`true`) traps focus, locks scrolling, and makes the rest of the page inert.
   * `'trap-focus'` traps focus but leaves the page usable. `false` also lets focus leave the dialog.
   */
  modal?: boolean | 'trap-focus'
  restoreFocus?: boolean
  role?: 'alertdialog' | 'dialog'
}

/**
 * A dialog on Zag.js's `dialog` machine. By default, Escape or an outside
 * press closes it and returns focus to its trigger.
 *
 * Args:
 *   open    : Whether the dialog stands open, which the machine writes back.
 *   options : Accessibility label, modality, focus targets, and dismissal rules.
 */
export class Dialog {
  readonly #api: ComputedRef<dialog.Api>
  readonly #open: Ref<boolean>

  constructor(open: Ref<boolean>, options: DialogOptions = {}) {
    this.#open = open
    this.#api = useConnected(dialog.machine, dialog.connect, (): Omit<dialog.Props, 'id'> => ({
      'aria-label': options.ariaLabel,
      dismissable: details => {
        if (details.reason === 'escape-key') return options.closeOnEscape ?? true
        return dialog.isDismissedFromInside(details) || (options.closeOnInteractOutside ?? true)
      },
      finalFocusEl: options.restoreFocus === false ? false : options.finalFocusEl,
      initialFocusEl: options.initialFocusEl,
      modal: options.modal ?? true,
      onOpenChange: ({ open: next }) => {
        this.#open.value = next
      },
      open: this.#open.value,
      role: options.role ?? 'dialog'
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
