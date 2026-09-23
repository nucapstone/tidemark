import { type VNode, defineComponent, h, ref } from 'vue'

import * as plate    from '../../lib/shared/analysis-plate.ts'
import * as analysis from '../../lib/shared/analysis.ts'
import { reaching }  from '../reaching.ts'

const SAID: Readonly<Record<analysis.Mark, string>> = {
  entry  : 'an entry',
  from   : 'came from',
  into   : 'ends up in',
  object : 'an object',
  table  : 'a table'
}

const flag = (on: boolean): string => on ? '1' : '0'

/**
 * A dot per mark the drawing uses, holding its name back until a reader reaches
 * for it, so the key stands beside the lower layers rather than under them and
 * costs the drawing no height.
 *
 * Args:
 *   marks: The marks the graph actually uses, which the key names.
 */
const key = (marks: readonly analysis.Mark[]): VNode => h('div', {
  'aria-label' : 'What each mark stands for',
  class        : 'tm-dag-key',
  role         : 'list'
}, marks.map(mark => h('div', { class: 'tm-dag-key-row', role: 'listitem', tabindex: 0 }, [
  h('span', { class: 'tm-caps tm-dag-key-name', style: { color: analysis.ink(mark) } }, SAID[mark]),
  h('i', {
    class : ['tm-dag-key-dot', { 'tm-dag-key-ring': ringed(mark) }],
    style : { '--tm-dag-ink': analysis.ink(mark) }
  })
])))

const ringed = (mark: analysis.Mark): boolean => analysis.TIDES.some(tide => tide === mark)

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

  drawn.dataset.lit = flag(lit !== null)
  drawn.querySelectorAll<SVGElement>('[data-step]').forEach(step => {
    const own         = step.dataset.step!
    step.dataset.near = flag(!lit || lit.has(own))
    step.dataset.on   = flag(own === name)
  })
  drawn.querySelectorAll<SVGElement>('[data-from]').forEach(run => {
    run.dataset.near = flag(!lit || (lit.has(run.dataset.from!) && lit.has(run.dataset.to!)))
  })

  const raised = name ? plate.tide(name, plan) : { over: '', under: '' }
  drawn.querySelector(`.${plate.WASH}`)!.innerHTML = raised.under
  drawn.querySelector(`.${plate.OVER}`)!.innerHTML = raised.over
}

/**
 * The analysis graph, drawn from the steps the package declares and lit a step
 * at a time.
 *
 * Reaching for a step holds every step it touches at full strength, drops the
 * rest, and raises the tide behind it, once per step rather than once per
 * pointer move. Nothing here is written down about the graph, which is read
 * from `graph.json` as the `docs:render` task wrote it out of the package.
 */
export const AnalysisGraph = defineComponent({
  name: 'AnalysisGraph',

  setup() {
    const plan              = analysis.laid()
    const frame             = ref<HTMLElement>()
    let held: string | null = null

    const hold = (name: string | null): void => {
      const drawn = frame.value?.querySelector('svg')
      if (name === held || !drawn) return
      held = name
      light(drawn, name, plan)
    }
    const reach = (event: Event): void => { hold(reaching(event.target, 'step')?.dataset.step ?? null) }
    const leave = (): void => { hold(null) }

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
      key([...analysis.kinds(plan.steps), ...analysis.TIDES])
    ])
  }
})
