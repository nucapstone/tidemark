import { DURATIONS, PAUSES }                     from '@tidemark/kit/drawing'
import { useIntervalFn, useTimeoutFn }           from '@vueuse/core'
import { tv }                                    from 'tailwind-variants/lite'
import { type VNode, computed, ref, shallowRef } from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { of }        from '../../../lib/shared/drawing/paint.ts'

/**
 * Where a step stands in a run, as one the run leaves out, one it has yet to
 * reach, the one computing, or one it has computed.
 */
type Stage = 'done' | 'due' | 'now' | 'out'

/**
 * The parts of the strip a run lays behind the command line's words, a band
 * per step seamed against the next, each filling from its left edge in its
 * step's hue as the step computes and staying full once it has.
 */
const PARTS = tv({
  slots: {
    band  : 'flex-1 shadow-seam',
    bands : 'pointer-events-none absolute inset-0 z-0 flex',
    fill  : 'block h-full origin-left wash-hue/20'
  },
  variants: {
    stage: {
      done : { fill: 'scale-x-100' },
      due  : { fill: 'scale-x-0' },
      now  : { fill: 'scale-x-100 motion-safe:transition-transform motion-safe:duration-compute motion-safe:ease-steady' },
      out  : { fill: 'scale-x-0' }
    }
  }
})

/**
 * A run of the graph's steps as the command line plays it, one step computing
 * at a time over `DURATIONS.compute` in the order the plate draws them, the run
 * holding its last step for `PAUSES.run` before it rests. `at` indexes the step
 * computing, so it stands past the last step while the run holds and below the
 * first while it rests.
 *
 * Args:
 *   plan: Reads the laid-out graph the run computes the steps of, as it
 *     stands once a reader has opened or moved its steps.
 */
export class Run {
  readonly at    = ref(-1)
  readonly order = shallowRef<readonly string[]>([])
  readonly open  = computed(() => this.at.value >= 0)

  readonly #plan     : () => analysis.Laid
  readonly #settling = useTimeoutFn(() => { this.rest() }, PAUSES.run, { immediate: false })
  readonly #ticking  = useIntervalFn(() => { this.#tick() }, DURATIONS.compute, { immediate: false })

  constructor(plan: () => analysis.Laid) {
    this.#plan = plan
  }

  /**
   * The strip of bands the command line lays behind its words, one for each
   * step the run computes, each filling in that step's hue as it computes.
   */
  readonly bands = (): VNode => (
    <span aria-hidden='true' class={PARTS().bands()}>
      {this.order.value.map(name => {
        const stage = this.stage(name)
        return (
          <i class={PARTS().band()} data-stage={stage} style={{ '--tm-hue': analysis.inkOf(analysis.by(this.#plan().steps, name)!) }}>
            <b class={PARTS({ stage }).fill()} />
          </i>
        )
      })}
    </span>
  )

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
    this.order.value = analysis.runOf(this.#plan(), name)
    this.at.value    = 0
    this.#ticking.resume()
  }

  /**
   * Marks each step and edge of `drawn` with where it stands in the run, or
   * clears every mark once the run rests. A fetch stands out of the run with
   * every step it feeds, and an edge is lit once the step it reaches has
   * started computing.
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
    this.#plan().fetches.forEach(fetch => {
      const box       = drawn.querySelector<SVGElement>(`[data-fetch="${fetch.name}"]`)!
      box.dataset.run = open && fetch.feeds.every(step => this.stage(step) === 'out') ? 'out' : ''
    })
    drawn.querySelectorAll<SVGElement>(`.${of('dag-edge')}`).forEach(edge => {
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
