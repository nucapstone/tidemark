import { DURATIONS, PAUSES }                        from '@tidemark/kit/drawing'
import { useIntervalFn, useTimeoutFn }              from '@vueuse/core'
import { type VNode, computed, h, ref, shallowRef } from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'

/**
 * Where a step stands in a run, as one the run leaves out, one it has yet to
 * reach, the one computing, or one it has computed.
 */
type Stage = 'done' | 'due' | 'now' | 'out'

/**
 * A run of the graph's steps as the command line plays it, one step computing
 * at a time over `DURATIONS.compute` in the order the plate draws them, the run
 * holding its last step for `PAUSES.run` before it rests. `at` indexes the step
 * computing, so it stands past the last step while the run holds and below the
 * first while it rests.
 *
 * Args:
 *   plan: The laid-out graph the run computes the steps of.
 */
export class Run {
  readonly at    = ref(-1)
  readonly order = shallowRef<readonly string[]>([])
  readonly open  = computed(() => this.at.value >= 0)

  readonly #plan     : analysis.Laid
  readonly #settling = useTimeoutFn(() => { this.rest() }, PAUSES.run, { immediate: false })
  readonly #ticking  = useIntervalFn(() => { this.#tick() }, DURATIONS.compute, { immediate: false })

  constructor(plan: analysis.Laid) {
    this.#plan = plan
  }

  /**
   * The strip of bands the command line lays behind its words, one for each
   * step the run computes, each filling in that step's hue as it computes.
   */
  readonly bands = (): VNode => h('span', { 'aria-hidden': 'true', class: 'tm-dag-bands' },
    this.order.value.map(name => h('i', {
      'data-stage' : this.stage(name),
      style        : { '--tm-dag-band-ink': analysis.inkOf(analysis.by(this.#plan.steps, name)!) }
    }, [h('b')])))

  readonly rest = (): void => {
    this.#ticking.pause()
    this.#settling.stop()
    this.at.value    = -1
    this.order.value = []
  }

  /**
   * Starts a run of the named step and every step it reads, or of every step
   * where none is named, dropping any run still playing.
   */
  readonly start = (name?: string): void => {
    this.rest()
    this.order.value = analysis.runOf(this.#plan, name)
    this.at.value    = 0
    this.#ticking.resume()
  }

  /**
   * Marks each step and edge of `drawn` with where it stands in the run, or
   * clears every mark once the run rests. An edge is lit once the step it
   * reaches has started computing.
   *
   * Args:
   *   drawn: The element holding the drawing.
   */
  staged(drawn: SVGSVGElement): void {
    const open = this.open.value
    drawn.dataset.run = open ? '1' : '0'
    drawn.querySelectorAll<SVGElement>('[data-step]').forEach(step => {
      step.dataset.run = open ? this.stage(step.dataset.step!) : ''
    })
    drawn.querySelectorAll<SVGElement>('.tm-dag-edge').forEach(edge => {
      edge.dataset.run = open && this.#reached(edge.dataset.to!) ? 'lit' : ''
    })
  }

  /**
   * Where the named step stands in the run.
   */
  stage(name: string): Stage {
    const index = this.order.value.indexOf(name)
    if (index < 0) return 'out'
    if (index < this.at.value) return 'done'
    return index === this.at.value ? 'now' : 'due'
  }

  readonly #tick = (): void => {
    this.at.value += 1
    if (this.at.value < this.order.value.length) return
    this.#ticking.pause()
    this.#settling.start()
  }

  readonly #reached = (name: string): boolean => ['now', 'done'].includes(this.stage(name))
}
