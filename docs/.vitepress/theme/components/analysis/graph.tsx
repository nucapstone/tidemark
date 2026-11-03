import { Card, markKey, reaching } from '@tidemark/kit/chrome'
import { PAUSES }                  from '@tidemark/kit/drawing'
import { tv }                      from 'tailwind-variants/lite'
import { type Ref, type VNode, defineComponent, onMounted, ref, watch, withKeys, withModifiers } from 'vue'

import * as plate    from '../../../lib/shared/analysis/plate.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { stepCard }  from './card.tsx'
import { Command }   from './command.tsx'
import { Run }       from './run.tsx'

/**
 * The graph's parts, a frame on the sunken ground holding the drawing at its
 * column's full width, its key standing in the lower right corner clear of
 * the frame's edge, each dot of the key in its mark's hue, and a ring where
 * the mark stands for a side of the tide. Inside a window that draws its own
 * frame, the graph drops its edge and stands centered at a narrower width.
 */
const PARTS = tv({
  slots: {
    dot   : 'shrink-0 rounded-pill',
    frame : 'tr @container relative box-border w-full bg-sunken py-14.4 pr-35.2 pl-12.8',
    plate : 'wide-children'
  },
  variants: {
    ringed   : { false: { dot: 'size-11 bg-hue' }, true: { dot: 'size-13 border-3 border-hue bg-page' } },
    windowed : { false: { frame: 'rounded-8 border border-rule' }, true: { frame: 'mx-auto max-w-368' } }
  }
})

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
 * costs the drawing no height. Each name takes the role its mark's words read
 * in, which stands apart from the mark's own hue where that hue reads only as a
 * mark.
 *
 * Args:
 *   marks: The marks the graph actually uses, which the key names.
 */
const key = (marks: readonly analysis.Mark[]): VNode => markKey('right-12.8 bottom-12.8', marks.map(mark => ({
  ink  : analysis.ink(mark),
  mark : <i class={PARTS({ ringed: ringed(mark) }).dot()} style={{ '--tm-hue': analysis.ink(mark) }} />,
  name : SAID[mark],
  word : analysis.word(mark)
})))

const ringed = (mark: analysis.Mark): boolean => analysis.TIDES.some(tide => tide === mark)

/**
 * How the plate answers a reader reaching for a step, beside the element the
 * drawing is set into. Reaching holds the step and every step it touches,
 * raises the tide behind it, and opens its card where the graph opens cards,
 * once per step rather than once per pointer move, while a playing run sets the
 * lighting aside and stages the drawing in its place until it rests.
 *
 * Args:
 *   plan  : The laid-out graph.
 *   card  : The card each step opens in.
 *   run   : The run the command line plays on the drawing.
 *   cards : Whether reaching for a step opens its card.
 */
function useReach(plan: analysis.Laid, card: Card<analysis.Step>, run: Run, cards: boolean): {
  frame : Ref<HTMLElement | undefined>
  leave : () => void
  reach : (event: Event) => void
} {
  const frame             = ref<HTMLElement>()
  let held: string | null = null

  const drawn = (): SVGSVGElement | null => frame.value?.querySelector('svg') ?? null
  const hold  = (name: string | null): void => {
    const svg = drawn()
    if (name === held || !svg || run.open.value) return
    held = name
    light(svg, name, plan)
  }

  if (cards) card.marking()
  watch([run.at, run.order], () => {
    const svg = drawn()
    if (!svg) return
    if (run.open.value) {
      held = null
      light(svg, null, plan)
    }
    run.staged(svg)
  }, { flush: 'post' })

  return {
    frame : frame,
    leave : () => {
      hold(null)
      card.release()
    },
    reach : event => {
      const at   = reaching(event.target, 'step')
      const step = at ? analysis.by(plan.steps, at.dataset.step!) : undefined
      hold(step?.name ?? null)
      if (!at || !step || !cards) return
      card.hold()
      if (at !== card.mark.value) card.open(step, at)
    }
  }
}

/**
 * Marks every step and edge with whether the held step touches it, and raises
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
  drawn.querySelectorAll<SVGElement>('[data-from]').forEach(edge => {
    edge.dataset.near = flag(!lit || (lit.has(edge.dataset.from!) && lit.has(edge.dataset.to!)))
  })

  const raised = name ? plate.tide(name, plan) : { over: '', under: '' }
  drawn.querySelector(`[data-tide="${plate.WASH}"]`)!.innerHTML = raised.under
  drawn.querySelector(`[data-tide="${plate.OVER}"]`)!.innerHTML = raised.over
}

/**
 * The analysis graph, drawn from the steps the package declares and lit a step
 * at a time, under the command line that runs it.
 *
 * Reaching for a step lights it and, where `cards` holds, opens its card,
 * pressing one types its name onto the command line and says which step it
 * pressed, and running the line plays the run on the drawing. A page opened
 * with a step named under `step` in its address opens with that step typed
 * onto the line. Where `windowed` holds, the graph stands in a window that
 * draws its own frame, as First Soundings sets it. Nothing here is written
 * down about the graph, which is read from `graph.json` as the `docs:render`
 * task wrote it out of the package.
 */
export const AnalysisGraph = defineComponent({
  name  : 'AnalysisGraph',
  props : { cards: { default: true, type: Boolean }, windowed: { default: false, type: Boolean } },
  emits : { pressed: (step: string) => step.length > 0 },

  setup(props, { emit }) {
    const plan                    = analysis.laid()
    const card                    = new Card<analysis.Step>(PAUSES.step)
    const run                     = new Run(plan)
    const command                 = new Command(plan.steps.map(step => step.name), run.start)
    const { frame, leave, reach } = useReach(plan, card, run, props.cards)
    const press = (event: Event): void => {
      const at = reaching(event.target, 'step')
      if (!at) return
      reach(event)
      run.rest()
      command.write(at.dataset.step!, event instanceof KeyboardEvent)
      emit('pressed', at.dataset.step!)
    }
    const shut  = withKeys((_event: KeyboardEvent) => { card.release() }, ['esc'])
    const enter = withKeys(withModifiers(press, ['prevent']), ['enter', 'space'])
    const keyed = (event: KeyboardEvent): void => {
      shut(event)
      enter(event)
    }
    onMounted(() => {
      const named = new URLSearchParams(location.search).get('step')
      if (named && analysis.by(plan.steps, named)) command.write(named, false)
    })

    return () => (
      <div class={PARTS({ windowed: props.windowed }).frame()}>
        {command.drawn(run.bands(), run.open.value)}
        <div
          class={PARTS().plate()}
          innerHTML={plate.analysisGraph(plan)}
          onFocusin={reach}
          onFocusout={leave}
          onKeydown={keyed}
          onPointerdown={press}
          onPointerleave={leave}
          onPointermove={reach}
          ref={frame}
        />
        {key([...analysis.kinds(plan.steps), ...analysis.TIDES])}
        {props.cards ? card.shown(step => stepCard(step, plan, card)) : null}
      </div>
    )
  }
})
