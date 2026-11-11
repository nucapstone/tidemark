import { PAUSES }               from '@tidemark/kit/drawing'
import { useTimeoutFn }         from '@vueuse/core'
import { reactive, shallowRef } from 'vue'

/**
 * Which kind's poster a reader holds, by resting a mouse on the kind's
 * sources or its poster for the pause `PAUSES.hold` names, by pressing on
 * them with a finger or a pen, or by resting the keyboard's focus there, and
 * which posters still finish the run they were in once let go. A held poster
 * plays its motion over and over, and a poster let go plays on to the end of
 * the run it is in, which ends where it started, so every motion stops at
 * rest.
 */
export class Playing {
  readonly held      = shallowRef<string | null>(null)
  readonly #posters  = new Map<string, Element>()
  readonly #settling = reactive(new Set<string>())
  readonly #waiting  = useTimeoutFn((kind: string) => { this.#hold(kind) }, PAUSES.hold, { immediate: false })

  /**
   * What the sources and the poster of `kind` take, so a mouse resting, a
   * finger or a pen pressing, or the keyboard's focus resting holds the kind.
   */
  handlers(kind: string): Record<string, (event: never) => void> {
    return {
      onFocusin       : (event: FocusEvent) => { if ((event.target as Element).matches(':focus-visible')) this.#hold(kind) },
      onFocusout      : () => { void this.#release(kind) },
      onPointercancel : () => { void this.#release(kind) },
      onPointerdown   : (event: PointerEvent) => { if (event.pointerType !== 'mouse') this.#hold(kind) },
      onPointerenter  : (event: PointerEvent) => { if (event.pointerType === 'mouse') this.#waiting.start(kind) },
      onPointerleave  : () => { void this.#release(kind) },
      onPointerup     : (event: PointerEvent) => { if (event.pointerType !== 'mouse') void this.#release(kind) }
    }
  }

  /**
   * Whether the poster of `kind` plays, held or finishing its run.
   */
  plays(kind: string): boolean {
    return this.held.value === kind || this.#settling.has(kind)
  }

  /**
   * Keeps the poster of `kind` as Vue mounts it, whose runs a release plays to
   * their end.
   */
  poster(kind: string): (element: unknown) => void {
    return (element) => {
      if (element instanceof Element) this.#posters.set(kind, element)
      else this.#posters.delete(kind)
    }
  }

  #hold(kind: string): void {
    this.#waiting.stop()
    if (this.held.value !== null && this.held.value !== kind) void this.#release(this.held.value)
    this.held.value = kind
    for (const run of this.#runs(kind)) run.effect?.updateTiming({ iterations: Infinity })
  }

  async #release(kind: string): Promise<void> {
    this.#waiting.stop()
    if (this.held.value !== kind) return
    this.held.value = null
    this.#settling.add(kind)
    const runs = this.#runs(kind)
    for (const run of runs) {
      run.effect?.updateTiming({ iterations: Math.floor(run.effect.getComputedTiming().currentIteration ?? 0) + 1 })
    }
    await Promise.allSettled(runs.map(run => run.finished))
    if (this.held.value !== kind) this.#settling.delete(kind)
  }

  #runs(kind: string): Animation[] {
    return this.#posters.get(kind)?.getAnimations({ subtree: true }) ?? []
  }
}
