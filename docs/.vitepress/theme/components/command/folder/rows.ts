import { computed, ref, useId } from 'vue'

import { type Reading, matches } from '../../../../lib/shared/command/readings.ts'

/**
 * What the rows tell the panel, the value a reader picks and the one they point
 * at, which is nothing once they point away.
 */
export interface Told {
  pick  : (value: string) => void
  point : (value: string | null) => void
}

/**
 * What the rows are given, as `CommandPicker` declares it.
 */
export interface Given {
  bars     : boolean
  fallback : string | null
  focus    : boolean
  help     : string
  label    : string
  noun     : string | null
  picked   : readonly string[]
  readings : readonly Reading[]
}

const MOVES: Readonly<Partial<Record<string, number>>> = {
  ArrowDown : 1,
  ArrowUp   : -1,
  End       : Infinity,
  Home      : -Infinity
}

/**
 * The rows a reader points along and picks from, meaning the words typed into
 * the search row, the rows those words leave, and the row pointed at.
 */
export class Rows {
  readonly given   : Given
  readonly id      = useId()
  readonly list    = ref<HTMLElement>()
  readonly pointed = ref<string | null>(null)
  readonly query   = ref('')
  readonly search  = ref<HTMLInputElement>()
  readonly told    : Told

  readonly found = computed(() => this.given.readings.filter(reading => matches(reading, this.query.value)))
  readonly marks = computed(() => this.query.value.split(/\s+/u).filter(Boolean))

  constructor(given: Given, told: Told) {
    this.given = given
    this.told  = told
  }

  /**
   * Moves the pointer `by` rows along the rows the search leaves, keeping the
   * caret in the search row where there is one.
   */
  aim(by: number): void {
    const values = this.found.value.map(reading => reading.value)
    const from   = this.pointed.value ? values.indexOf(this.pointed.value) : -1
    const next   = values[Math.max(0, Math.min(values.length - 1, from + by))]
    if (next === undefined) return
    this.point(next)
    this.row(next)?.scrollIntoView({ block: 'nearest' })
    if (!this.given.noun) this.row(next)?.focus()
  }

  /**
   * Answers a key pressed inside the rows, arrows moving along them, and in the
   * search row Enter naming the row pointed at and Backspace on an empty search
   * dropping the last word named.
   */
  keyed(event: KeyboardEvent): void {
    const move = MOVES[event.key]
    if (move !== undefined && !(this.given.noun && Math.abs(move) === Infinity)) {
      event.preventDefault()
      this.aim(move)
    }
    if (!this.given.noun) return
    const dropped = event.key === 'Backspace' && !this.query.value && !event.repeat
      ? this.given.picked.at(-1)
      : undefined
    const picked = event.key === 'Enter' ? this.pointed.value : dropped
    if (!picked) return
    event.preventDefault()
    this.told.pick(picked)
  }

  /**
   * Points at the row holding `value`, or at none, and tells the panel so it
   * previews the value in the line.
   */
  point(value: string | null): void {
    this.pointed.value = value
    this.told.point(value)
  }

  /**
   * The row holding `value`, where the search leaves it among the rows.
   */
  row(value: string): HTMLElement | null {
    return this.list.value?.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`) ?? null
  }
}
