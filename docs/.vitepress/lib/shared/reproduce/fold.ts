import { nextTick, reactive, shallowReactive } from 'vue'

/**
 * The key a header answers beside the header it moves the focus to, counted
 * from the header the key is pressed on among `count` of them.
 */
const MOVES: Readonly<Record<string, (at: number, count: number) => number>> = {
  ArrowDown  : at => at + 1,
  ArrowLeft  : at => at - 1,
  ArrowRight : at => at + 1,
  ArrowUp    : at => at - 1,
  End        : (_, count) => count - 1,
  Home       : () => 0
}

/**
 * The steps of an accordion, one of them open at a time or none, and every
 * step opened so far, which stays drawn so it folds away in motion. A header's
 * arrow keys move the focus to the header before or after it, wrapping round
 * at either end, and Home and End move it to the first and the last, as the
 * ARIA Authoring Practices set out for an accordion.
 */
export class Fold {
  readonly count : number
  readonly heads : HTMLElement[] = []
  readonly state : { open: number | null, seen: Set<number> }

  /**
   * Opens step `first` of `count` steps.
   */
  constructor(count: number, first: number) {
    this.count = count
    this.state = shallowReactive({ open: first, seen: reactive(new Set([first])) })
  }

  /**
   * Opens step `at`, or closes it where it is the step open, moving the focus
   * to its header once drawn where `focus` is set.
   */
  go(at: number, focus = false): void {
    this.state.seen.add(at)
    this.state.open = this.state.open === at ? null : at
    if (focus) void nextTick(() => { this.heads[at]?.focus() })
  }

  /**
   * Moves the focus as the key `event` names, pressed on the header of step
   * `at`, and leaves every other key to the browser.
   */
  keyed(event: KeyboardEvent, at: number): void {
    const move = MOVES[event.key]
    if (!move) return
    event.preventDefault()
    this.heads[(move(at, this.count) + this.count) % this.count]?.focus()
  }

  /**
   * Whether step `at` is the one open.
   */
  opens(at: number): boolean {
    return this.state.open === at
  }
}
