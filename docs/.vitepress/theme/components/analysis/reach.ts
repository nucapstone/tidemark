import { Card, reaching } from '@tidemark/kit/chrome'
import { PAUSES } from '@tidemark/kit/drawing'
import { watch } from 'vue'

import * as plate from '../../../lib/shared/analysis/plate.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'
import type { Arranged } from './arranged.ts'
import type { Run } from './run.tsx'

const flag = (on: boolean): string => (on ? '1' : '0')

/**
 * Builds the card a step opens in, which waits `PAUSES.step` before it opens.
 */
export const heldCard = (): Card<analysis.Step> => new Card<analysis.Step>(PAUSES.step)

/**
 * Marks every step, fetch, and edge with whether the held step touches it,
 * and raises the tide behind it, a fetch touching it where it feeds a step
 * that does. Passing no name sets the whole drawing back.
 *
 * Args:
 *   drawn : The element holding the drawing.
 *   name  : The step a reader is holding, or nothing once they have left.
 *   plan  : The laid-out graph, which both the lit set and the tide read.
 */
export function light(drawn: SVGSVGElement, name: string | null, plan: analysis.Laid): void {
  const lit = name ? analysis.kin(name, plan.steps) : null
  const near = (one: string): boolean =>
    !lit || lit.has(one) || plan.fetches.some(fetch => fetch.name === one && fetch.feeds.some(step => lit.has(step)))

  drawn.dataset.lit = flag(lit !== null)
  plate.boxesIn(drawn).forEach(([box, own]) => {
    box.dataset.near = flag(near(own))
    box.dataset.on = flag(own === name)
  })
  drawn.querySelectorAll<SVGElement>('[data-from]').forEach(edge => {
    edge.dataset.near = flag(near(edge.dataset.from!) && (!lit || lit.has(edge.dataset.to!)))
  })

  const raised = name ? plate.tide(name, plan) : { over: '', under: '' }
  drawn.querySelector(`[data-tide="${plate.WASH}"]`)!.innerHTML = raised.under
  drawn.querySelector(`[data-tide="${plate.OVER}"]`)!.innerHTML = raised.over
}

/**
 * Keep the same step lit across redraws until a run takes over the drawing.
 */
function useLighting({ frame, plan }: Arranged, run: Run) {
  let held: string | null = null

  const drawn = (): SVGSVGElement | null => frame.value?.querySelector('svg') ?? null
  const hold = (name: string | null): void => {
    const svg = drawn()
    if (name === held || !svg || run.open.value) return
    held = name
    light(svg, name, plan.value)
  }

  watch(
    [run.at, run.order],
    () => {
      const svg = drawn()
      if (!svg) return
      if (run.open.value) {
        held = null
        light(svg, null, plan.value)
      }
      run.staged(svg)
    },
    { flush: 'post' }
  )

  const redrawn = (svg: SVGSVGElement): void => {
    if (!run.open.value) light(svg, held, plan.value)
    run.staged(svg)
  }
  return { hold, redrawn }
}

/**
 * Open a card once per step and release it when the pointer leaves or the
 * graph is redrawn.
 */
export function useReach(arranged: Arranged, card: Card<analysis.Step>, run: Run, cards: () => boolean) {
  card.marking()
  const { hold, redrawn } = useLighting(arranged, run)
  arranged.redrawing(svg => {
    card.release()
    redrawn(svg)
  })
  return {
    leave: () => {
      hold(null)
      card.release()
    },
    reach: (event: Event) => {
      const at = reaching(event.target, 'step')
      const step = at ? analysis.by(arranged.plan.value.steps, at.dataset.step!) : undefined
      hold(step?.name ?? null)
      if (!at || !step || !cards()) return
      card.hold()
      if (at !== card.mark.value) card.open(step, at)
    }
  }
}
