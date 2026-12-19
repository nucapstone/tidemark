import * as tabs                    from '@zag-js/tabs'
import { type ComputedRef, type Ref } from 'vue'

import { useConnected } from './machine.ts'

/**
 * How a tab strip activates, orients, and labels its tabs.
 */
export interface TabsOptions {
  activationMode? : 'automatic' | 'manual'
  deselectable?   : boolean
  ids?            : tabs.ElementIds
  label?          : string
  loopFocus?      : boolean
  orientation?    : 'horizontal' | 'vertical'
  panels?         : boolean
  reversed?       : boolean
}

/**
 * A tab strip and its panels on Zag.js's `tabs` machine, managing
 * `role='tablist'`, `role='tab'`, `role='tabpanel'`, `aria-selected`,
 * `aria-controls`, roving `tabindex`, and arrow/Home/End keyboard navigation.
 *
 * Args:
 *   value   : The active tab's key, which the machine writes back.
 *   options : Orientation, activation mode, accessible list label, focus
 *     wrapping, and whether vertical arrow keys advance upward (`reversed`).
 */
export class Tabs {
  readonly #activation  : 'automatic' | 'manual'
  readonly #api         : ComputedRef<tabs.Api>
  readonly #loopFocus   : boolean
  readonly #orientation : 'horizontal' | 'vertical'
  readonly #panels      : boolean
  readonly #reversed    : boolean
  readonly #value       : Ref<string | null>

  constructor(value: Ref<string | null>, options: TabsOptions = {}) {
    this.#activation  = options.activationMode ?? 'automatic'
    this.#loopFocus   = options.loopFocus ?? true
    this.#orientation = options.orientation ?? 'horizontal'
    this.#panels      = options.panels ?? true
    this.#reversed    = options.reversed ?? false
    this.#value       = value
    this.#api         = useConnected(tabs.machine, tabs.connect, () => ({
      activationMode : this.#activation,
      deselectable   : options.deselectable ?? false,
      ids            : options.ids,
      loopFocus      : this.#loopFocus,
      navigate       : () => {},
      onValueChange  : ({ value: next }: tabs.ValueChangeDetails) => { this.#value.value = next },
      orientation    : this.#orientation,
      translations   : options.label ? { listLabel: options.label } : undefined,
      value          : this.#value.value
    }))
  }

  /**
   * What the element holding the tabs takes (`role='tablist'`,
   * `aria-orientation`, and arrow/Home/End keyboard navigation).
   */
  get list() {
    const props     = this.#api.value.getListProps() as Record<string, unknown>
    const onKeydown = props.onKeydown as ((event: KeyboardEvent) => void) | undefined
    return {
      ...props,
      onKeydown: (event: KeyboardEvent) => {
        const step = this.#stepFor(event.key)
        if (step !== undefined) {
          const list = event.currentTarget as HTMLElement
          const all  = [...list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])')]
          const from = all.indexOf(event.target as HTMLElement)
          if (from >= 0 && all.length > 0) {
            const raw    = step === 'first' ? 0 : step === 'last' ? all.length - 1 : from + step
            const target = this.#loopFocus
              ? all[(raw + all.length) % all.length]
              : all[Math.max(0, Math.min(all.length - 1, raw))]
            if (target) {
              event.preventDefault()
              target.focus()
              const key = target.dataset.value
              if (key !== undefined && this.#activation === 'automatic') this.#api.value.setValue(key)
              return
            }
          }
        }
        onKeydown?.(event)
      }
    }
  }

  /**
   * What the outer element wrapping tabs and panels takes.
   */
  get root() {
    return this.#api.value.getRootProps()
  }

  /**
   * The key of the active tab.
   */
  get value(): string | null {
    return this.#api.value.value
  }

  /**
   * What the panel for `key` takes, omitting `hidden` when `keepMounted` holds
   * (such as inside a `Stack`).
   */
  panel(key: string, keepMounted = false) {
    const props = this.#api.value.getContentProps({ value: key })
    if (!keepMounted) return props
    const { hidden: _, ...kept } = props
    return kept
  }

  /**
   * Whether `key` is the selected tab.
   */
  selected(key: string): boolean {
    return this.#api.value.getTriggerState({ value: key }).selected
  }

  /**
   * Selects `key` programmatically.
   */
  setValue(key: string): void {
    this.#api.value.setValue(key)
  }

  /**
   * What one tab button or link takes (`role='tab'`, `aria-selected`,
   * `aria-controls` when panels are rendered, roving `tabindex`). Pass
   * `link: true` for `<a>` tabs so `type='button'` is omitted, and
   * `fallback: true` on one tab when the strip allows no active tab so
   * keyboard `Tab` can still reach it.
   */
  trigger(key: string, options: { disabled?: boolean, fallback?: boolean, link?: boolean } = {}) {
    const props = {
      ...(this.#api.value.getTriggerProps({ disabled: options.disabled, value: key }) as Record<string, unknown>)
    }
    if (options.link) Reflect.deleteProperty(props, 'type')
    if (!this.#panels) Reflect.deleteProperty(props, 'aria-controls')
    if (options.fallback && this.#api.value.value === null && !options.disabled) props.tabindex = 0
    return props
  }

  #stepFor(key: string): 'first' | 'last' | -1 | 1 | undefined {
    if (key === 'Home') return 'first'
    if (key === 'End') return 'last'
    if (this.#orientation === 'horizontal') {
      if (key === 'ArrowLeft') return -1
      if (key === 'ArrowRight') return 1
      return undefined
    }
    const sign = this.#reversed ? -1 : 1
    if (key === 'ArrowUp') return (-1 * sign) as -1 | 1
    if (key === 'ArrowDown') return (1 * sign) as -1 | 1
    return undefined
  }
}
