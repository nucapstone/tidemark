import { type VNode, defineComponent, h, ref } from 'vue'

import * as analysis from '../../lib/shared/analysis.ts'
import * as plate    from '../../lib/shared/analysis-plate.ts'

/** What each mark in the key stands for, named the way the prose around it names them. */
const SAID: Readonly<Record<analysis.Mark, string>> = {
  entry  : 'an entry',
  from   : 'came from',
  into   : 'ends up in',
  object : 'an object',
  table  : 'a table'
}

/** The two marks that name a direction rather than a kind, drawn as a step inside its wash. */
const TIDES: readonly analysis.Mark[] = ['from', 'into']

/** The step a pointer or a focus fell inside, which carries its name. */
const reached = (from: EventTarget | null): string | null =>
  ((from as HTMLElement | null)?.closest?.('[data-step]') as HTMLElement | null)
    ?.dataset.step ?? null

/**
 * Marks every step and run with whether the held step touches it, and raises
 * the tide behind it. Passing no name sets the whole drawing back.
 *
 * Args:
 *   drawn : The element holding the drawing.
 *   name  : The step a reader is holding, or nothing once they have left.
 *   plan  : The laid-out graph, which both the lit set and the tide read.
 */
export function light(drawn: SVGSVGElement, name: string | null, plan: analysis.Laid): void {
  const lit = name ? analysis.kin(name, plan.steps) : null

  drawn.dataset.lit = lit ? '1' : '0'
  drawn.querySelectorAll<SVGElement>('[data-step]').forEach(step => {
    const own = step.dataset.step!
    step.dataset.near = !lit || lit.has(own) ? '1' : '0'
    step.dataset.on   = own === name ? '1' : '0'
  })
  drawn.querySelectorAll<SVGElement>('[data-from]').forEach(run => {
    const touches = !lit || (lit.has(run.dataset.from!) && lit.has(run.dataset.to!))
    run.dataset.near = touches ? '1' : '0'
  })

  const raised = name ? plate.tide(name, plan) : { over: '', under: '' }
  drawn.querySelector(`.${plate.WASH}`)!.innerHTML = raised.under
  drawn.querySelector(`.${plate.OVER}`)!.innerHTML = raised.over
}

/**
 * A dot per mark the drawing uses, holding its name back until a reader
 * reaches for it, so the key stands beside the lower layers rather than under
 * them and costs the drawing no height.
 *
 * Args:
 *   marks: The marks the graph actually uses, which the key names.
 */
const key = (marks: readonly analysis.Mark[]): VNode => h('div', {
  'aria-label' : 'What each mark stands for',
  class        : 'tm-dag-key',
  role         : 'list'
}, marks.map(mark => h('div', {
  class    : 'tm-dag-key-row',
  role     : 'listitem',
  tabindex : 0
}, [
  h('span', { class: 'tm-dag-key-name', style: { color: analysis.ink(mark) } }, SAID[mark]),
  h('i', {
    class : `tm-dag-key-dot${TIDES.includes(mark) ? ' tm-dag-key-ring' : ''}`,
    style : { '--tm-dag-ink': analysis.ink(mark) }
  })
])))

/**
 * The analysis graph, drawn from the steps the package declares and lit a step
 * at a time.
 *
 * Reaching for a step holds every step it touches at full strength, drops the
 * rest, and raises the tide behind it. Nothing here is written down about the
 * graph, which is read from `graph.json` as the `docs:render` task wrote it out
 * of the package.
 */
export const AnalysisGraph = defineComponent({
  name : 'AnalysisGraph',

  setup() {
    const plan  = analysis.laid()
    const frame = ref<HTMLElement>()
    let held: string | null = null

    const show = (name: string | null): void => {
      const drawn = frame.value?.querySelector('svg')
      if (drawn) light(drawn, name, plan)
    }

    // The work is done once per step rather than once per pointer move.
    const reach = (event: Event): void => {
      const name = reached(event.target)
      if (name !== held) { held = name; show(name) }
    }
    const leave = (): void => { held = null; show(null) }

    return () => h('div', { class: 'tr tm-dag-frame' }, [
      h('div', {
        class          : 'tm-dag-plate',
        innerHTML      : plate.analysisGraph(plan),
        onFocusin      : reach,
        onFocusout     : leave,
        onPointerleave : leave,
        onPointermove  : reach,
        ref            : frame
      }),
      key([...analysis.kinds(plan.steps), ...TIDES])
    ])
  }
})
