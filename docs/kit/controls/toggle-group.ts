import * as toggleGroup                                                     from '@zag-js/toggle-group'
import { type ComputedRef, type Ref, getCurrentInstance, onBeforeUpdate } from 'vue'

import { useConnected } from './machine.ts'

/**
 * How a toggle-button group handles selection and roving keyboard focus.
 */
export interface ToggleGroupOptions {
  bothAxes?     : boolean
  deselectable? : boolean
  disabled?     : boolean
  ids?          : toggleGroup.ElementIds
  loopFocus?    : boolean
  multiple?     : boolean
  orientation?  : 'horizontal' | 'vertical'
  rovingFocus?  : boolean
}

/**
 * A group of toggle buttons on Zag.js's `toggle-group` machine, managing
 * `role='group'`, `aria-pressed`, single-deselectable or multi-select state,
 * and roving-tabindex arrow/Home/End keyboard navigation.
 *
 * Args:
 *   value   : The keys of the toggles currently pressed, which the machine
 *     writes back.
 *   options : Single vs. multi-select, deselectability, orientation, and
 *     roving focus settings.
 */
export class ToggleGroup {
  readonly #api         : ComputedRef<toggleGroup.Api>
  readonly #bothAxes    : boolean
  #first                : string | null = null
  readonly #loopFocus   : boolean
  readonly #orientation : 'horizontal' | 'vertical'
  readonly #rovingFocus : boolean
  readonly #value       : Ref<readonly string[]>

  constructor(value: Ref<readonly string[]>, options: ToggleGroupOptions = {}) {
    this.#bothAxes    = options.bothAxes ?? false
    this.#loopFocus   = options.loopFocus ?? true
    this.#orientation = options.orientation ?? 'horizontal'
    this.#rovingFocus = options.rovingFocus ?? true
    this.#value       = value
    if (getCurrentInstance()) onBeforeUpdate(() => { this.#first = null })
    this.#api         = useConnected(toggleGroup.machine, toggleGroup.connect, () => ({
      deselectable  : options.deselectable ?? true,
      disabled      : options.disabled,
      ids           : options.ids,
      loopFocus     : this.#loopFocus,
      multiple      : options.multiple ?? false,
      onValueChange : ({ value: next }: toggleGroup.ValueChangeDetails) => { this.#value.value = next },
      orientation   : this.#orientation,
      rovingFocus   : this.#rovingFocus,
      value         : [...this.#value.value]
    }))
  }

  /**
   * What the group container takes, stripping Zag's inline outline style and
   * root `tabindex` so focus enters the roving item directly instead of
   * turning the group wrapper into a tab stop.
   */
  get root() {
    this.#first = null
    const { style: _, tabindex: __, ...rest } = this.#api.value.getRootProps() as Record<string, unknown>
    return rest
  }

  /**
   * The keys of the toggles currently pressed.
   */
  get value(): readonly string[] {
    return this.#api.value.value
  }

  /**
   * What the toggle button for `key` takes (`aria-pressed`, `data-pressed`,
   * roving `tabindex`, and arrow-key navigation).
   */
  item(key: string, disabled = false) {
    const props     = this.#api.value.getItemProps({ disabled, value: key }) as Record<string, unknown>
    const onKeydown = props.onKeydown as ((event: KeyboardEvent) => void) | undefined
    const root      = this.#api.value.getRootProps() as Record<string, unknown>
    let tabindex    = props.tabindex as number | undefined
    if (this.#rovingFocus && !disabled && root.tabindex === 0 && tabindex !== 0) {
      this.#first ??= key
      if (key === (this.#value.value[0] ?? this.#first)) tabindex = 0
    }
    return {
      ...props,
      tabindex,
      onKeydown: (event: KeyboardEvent) => {
        if (this.#rovingFocus && !disabled) {
          const step = this.#stepFor(event.key)
          if (step !== undefined) {
            const button = event.currentTarget as HTMLElement
            const scope  = button
              .closest('[data-toggle-group-root]')
              ?.querySelectorAll<HTMLElement>('[data-toggle-group-item]:not([data-disabled])')
            const all    = scope ? [...scope] : []
            const from   = all.indexOf(button)
            if (from >= 0 && all.length > 0) {
              const raw    = step === 'first' ? 0 : step === 'last' ? all.length - 1 : from + step
              const target = this.#loopFocus
                ? all[(raw + all.length) % all.length]
                : all[Math.max(0, Math.min(all.length - 1, raw))]
              if (target) {
                event.preventDefault()
                event.stopPropagation()
                target.focus({ preventScroll: true })
                return
              }
            }
          }
        }
        onKeydown?.(event)
      }
    }
  }

  /**
   * Whether `key` is currently pressed.
   */
  pressed(key: string): boolean {
    return this.#api.value.getItemState({ value: key }).pressed
  }

  /**
   * Sets the pressed keys programmatically.
   */
  setValue(value: readonly string[]): void {
    this.#api.value.setValue([...value])
  }

  #stepFor(key: string): 'first' | 'last' | -1 | 1 | undefined {
    if (key === 'Home') return 'first'
    if (key === 'End') return 'last'
    if (this.#bothAxes) {
      if (key === 'ArrowLeft' || key === 'ArrowUp') return -1
      if (key === 'ArrowRight' || key === 'ArrowDown') return 1
      return undefined
    }
    if (this.#orientation === 'horizontal') {
      if (key === 'ArrowLeft') return -1
      if (key === 'ArrowRight') return 1
      return undefined
    }
    if (key === 'ArrowUp') return -1
    if (key === 'ArrowDown') return 1
    return undefined
  }
}
