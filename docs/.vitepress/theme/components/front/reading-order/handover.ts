import type { Ref } from 'vue'

import type { Level } from '../../../../lib/shared/front/tide.ts'
import { clamp }      from '../../../../lib/shared/svg.ts'

/**
 * The plate beside the staff, handed from one section to the next as the water
 * travels between their rungs. The section the water moves toward shows by as
 * much of the way as the water has come, never less than it has shown already,
 * and the section it left fades by as much, until the water reaches the rung
 * and the plate stands on the section each layer's own class names.
 */
export class Handover {
  readonly #at    : Ref<number>
  readonly #plate : Ref<HTMLElement | undefined>

  #from  = 0
  #share = 1
  #start = 0
  #to    = 0

  constructor(plate: Ref<HTMLElement | undefined>, at: Ref<number>) {
    this.#at    = at
    this.#plate = plate
  }

  /**
   * The section the plate is handed from.
   */
  get from(): number {
    return this.#from
  }

  /**
   * Whether the plate is still being handed over, the water short of the rung.
   */
  get moving(): boolean {
    return this.#share < 1
  }

  /**
   * How much the section handed to shows, which is as much of the way from one
   * section's rung to the other's as the water has come but never less than it
   * has shown, and the whole once the water reaches the rung.
   */
  get share(): number {
    return this.#share
  }

  /**
   * The section the plate is handed to.
   */
  get to(): number {
    return this.#to
  }

  /**
   * Shows each section's layers by the share of the way the water at `level`
   * has come toward `goal`, taking up a new handover from wherever the water
   * stands once the rung reached changes.
   */
  readonly follow = (level: Level, goal: number): void => {
    if (this.#at.value !== this.#to) this.#begin(this.#at.value, level.y)
    const span  = this.#start - goal
    this.#share = Math.max(this.#share, span === 0 ? 1 : clamp((this.#start - level.y) / span, 0, 1))
    this.#plate.value?.querySelectorAll<HTMLElement>('[data-section]').forEach(layer => {
      const shown = this.#shownOf(Number(layer.dataset.section))
      layer.style.opacity    = shown === undefined ? '' : String(shown)
      layer.style.visibility = shown === undefined ? '' : 'visible'
    })
  }

  /**
   * Hands the plate toward section `to` from the section showing most, or from
   * the other one where the reader turns back to the section showing most, which
   * then carries on from what it already shows.
   */
  #begin(to: number, from: number): void {
    const held  = this.#share < 0.5 ? this.#from : this.#to
    const other = held === this.#to ? this.#from : this.#to
    this.#share = held === to ? Math.max(this.#share, 1 - this.#share) : 0
    this.#from  = held === to ? other : held
    this.#start = from
    this.#to    = to
  }

  /**
   * How much a layer of `section` shows while the plate is handed over, or
   * nothing once the water has reached its rung or the section takes no part.
   */
  #shownOf(section: number): number | undefined {
    if (!this.moving) return undefined
    if (section === this.#to) return this.#share
    return section === this.#from ? 1 - this.#share : undefined
  }
}
