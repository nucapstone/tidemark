import { Card, markKey, onPressKey, reaching } from '@tidemark/kit/chrome'
import { PAUSES } from '@tidemark/kit/drawing'
import { tv } from 'tailwind-variants/lite'
import { type Ref, type VNode, defineComponent, mergeProps, onMounted, watch } from 'vue'

import * as plate from '../../../lib/shared/analysis/plate.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { Arranged } from './arranged.ts'
import { stepCard } from './card.tsx'
import { Command } from './command.tsx'
import { Run } from './run.tsx'

/**
 * The graph's parts, a frame on the sunken ground holding the drawing, its
 * key standing in the lower right corner clear of the frame's edge, each dot
 * of the key in its mark's hue, and a ring where the mark stands for a side
 * of the tide, beside the controls in the lower left that expand the graph and
 * set every moved step back. On a page the drawing stands at its own size in
 * a strip that scrolls sideways, and expanded, the frame lays over the whole
 * window with the drawing scrolling beneath the command line, whereas inside
 * a window that draws its own frame, the graph drops its edge and scales the
 * drawing to stand centered at a narrower width.
 */
const PARTS = tv({
  compoundVariants: [
    { class: { frame: 'rounded-8 border border-rule', scroll: 'overflow-x-auto' }, expanded: false, windowed: false }
  ],
  slots: {
    button: 'tm-button tm-button-compact',
    controls: 'absolute bottom-12.8 left-12.8 flex gap-6',
    dot: 'shrink-0 rounded-pill',
    frame: 'tr @container box-border w-full bg-sunken py-14.4 pr-35.2 pl-12.8',
    plate: 'wide-children',
    scroll: ''
  },
  variants: {
    expanded: {
      false: { frame: 'relative' },
      true: { frame: 'fixed inset-0 flex flex-col', scroll: 'min-h-0 flex-1 overflow-auto' }
    },
    ringed: { false: { dot: 'size-11 bg-hue' }, true: { dot: 'size-13 border-3 border-hue bg-page' } },
    windowed: { false: {}, true: { frame: 'mx-auto max-w-368' } }
  }
})

/**
 * The stacking order the expanded frame stands at, one step above the theme's
 * backdrop, so the frame covers every layer the theme lays over a page while
 * its menus are closed.
 */
const RAISED = { zIndex: 'calc(var(--vp-z-index-backdrop) + var(--tm-stack-1))' }

const SAID: Readonly<Record<analysis.Mark, string>> = {
  entry: 'an entry',
  fetch: 'a fetch',
  from: 'came from',
  into: 'ends up in',
  object: 'an object',
  table: 'a table'
}

/**
 * Types onto the command line the step a page's address names under `step`,
 * once the page mounts, where the graph declares one of that name.
 */
const addressed = (command: Command): void => {
  onMounted(() => {
    const named = new URLSearchParams(location.search).get('step')
    if (named && analysis.by(analysis.STEPS, named)) command.write(named, false)
  })
}

const flag = (on: boolean): string => (on ? '1' : '0')

/**
 * A dot per mark the drawing uses, holding its name back until a reader reaches
 * for it, so the key stands beside the lower columns rather than under them and
 * costs the drawing no height. Each name takes the role its mark's words read
 * in, which stands apart from the mark's own hue where that hue reads only as a
 * mark.
 *
 * Args:
 *   marks: The marks the graph actually uses, which the key names.
 */
const key = (marks: readonly analysis.Mark[]): VNode =>
  markKey(
    'right-12.8 bottom-12.8',
    marks.map(mark => ({
      ink: analysis.ink(mark),
      mark: <i class={PARTS({ ringed: ringed(mark) }).dot()} style={{ '--tm-hue': analysis.ink(mark) }} />,
      name: SAID[mark],
      word: analysis.word(mark)
    }))
  )

/**
 * The marks the key names, every kind the graph's steps take, the fetch where
 * the graph draws one, and the two tides.
 */
const used = (plan: analysis.Laid): analysis.Mark[] => [
  ...analysis.kinds(plan.steps),
  ...(plan.fetches.length > 0 ? ['fetch' as const] : []),
  ...analysis.TIDES
]

/**
 * The controls in the frame's lower left, the one expanding the graph over
 * the window and minimizing it back, which a graph standing in a window that
 * draws its own frame leaves out, and the one setting every moved step back,
 * shown only while a reader has moved one.
 */
type GraphDialog = ReturnType<Arranged['useDialog']>

const controls = (arranged: Arranged, dialog: GraphDialog, windowed: boolean): VNode => {
  const expanded = arranged.expanded.value
  return (
    <div class={PARTS().controls()}>
      {windowed ? null : (
        <button
          {...mergeProps(dialog.trigger, { class: PARTS().button(), 'data-expand': '' })}
          aria-expanded={expanded}
        >
          {expanded ? 'Minimize the graph' : 'Expand the graph'}
        </button>
      )}
      {arranged.pins.value.size > 0 ? (
        <button class={PARTS().button()} onClick={arranged.reset} type='button'>
          Reset positions
        </button>
      ) : null}
    </div>
  )
}

const ringed = (mark: analysis.Mark): boolean => analysis.TIDES.some(tide => tide === mark)

/**
 * How the plate answers a reader reaching for a step, beside the element the
 * drawing is set into. Reaching holds the step and every step it touches,
 * raises the tide behind it, and opens its card while `cards` holds, once per
 * step rather than once per pointer move, while a playing run sets the
 * lighting aside and stages the drawing in its place until it rests.
 *
 * Args:
 *   frame : The element the drawing is set into.
 *   plan  : The laid-out graph, read again each time it moves.
 *   card  : The card each step opens in.
 *   run   : The run the command line plays on the drawing.
 *   cards : Whether reaching for a step opens its card, read each time.
 */
function useReach(
  frame: Ref<HTMLElement | undefined>,
  plan: Ref<analysis.Laid>,
  card: Card<analysis.Step>,
  run: Run,
  cards: () => boolean
): {
  leave: () => void
  reach: (event: Event) => void
  redrawn: (drawn: SVGSVGElement) => void
} {
  let held: string | null = null

  const drawn = (): SVGSVGElement | null => frame.value?.querySelector('svg') ?? null
  const hold = (name: string | null): void => {
    const svg = drawn()
    if (name === held || !svg || run.open.value) return
    held = name
    light(svg, name, plan.value)
  }

  card.marking()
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

  return {
    leave: () => {
      hold(null)
      card.release()
    },
    reach: event => {
      const at = reaching(event.target, 'step')
      const step = at ? analysis.by(plan.value.steps, at.dataset.step!) : undefined
      hold(step?.name ?? null)
      if (!at || !step || !cards()) return
      card.hold()
      if (at !== card.mark.value) card.open(step, at)
    },
    redrawn: svg => {
      card.release()
      if (!run.open.value) light(svg, held, plan.value)
      run.staged(svg)
    }
  }
}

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
 * The analysis graph, drawn from the steps the package declares and lit a step
 * at a time, under the command line that runs it.
 *
 * Reaching for a step lights it and, where `cards` holds, opens its card,
 * pressing one types its name onto the command line and says which step it
 * pressed, and running the line plays the run on the drawing. Dragging a
 * step, or holding Alt with the up or down arrow on one, moves it up or down
 * its column, the other steps there moving clear, and a control in the lower
 * left sets every moved step back. The control beside it expands the graph
 * over the whole window, closing any card left open, where each step tells
 * its summary beneath its name, opens no card, and, where its process holds
 * an operation, carries a control at its right end that opens the step into
 * its process and closes it, the other boxes moving clear. Tab stays among
 * the expanded graph's own controls, and the control minimizes it back, as
 * Escape does, closing every open step. A page opened with a step named under `step` in its address
 * opens with that step typed onto the line. Where `windowed` holds, the
 * graph stands in a window that draws its own frame, as First Soundings sets
 * it. Nothing here is
 * written down about the graph, which is read from `graph.json` as the
 * `docs:render` task wrote it out of the package.
 */
export const AnalysisGraph = defineComponent({
  name: 'AnalysisGraph',
  props: { cards: { default: true, type: Boolean }, windowed: { default: false, type: Boolean } },
  emits: { pressed: (step: string) => step.length > 0 },

  setup(props, { emit }) {
    const arranged = new Arranged()
    const dialog = arranged.useDialog()
    const { frame, plan } = arranged
    const card = new Card<analysis.Step>(PAUSES.step)
    const run = new Run(() => plan.value)
    const command = new Command(
      plan.value.steps.map(step => step.name),
      run.start
    )
    const cards = (): boolean => props.cards && !arranged.expanded.value
    const { leave, reach, redrawn } = useReach(frame, plan, card, run, cards)
    const press = (event: Event): void => {
      const at = reaching(event.target, 'step')
      if (!at) return
      reach(event)
      run.rest()
      command.write(at.dataset.step!, event instanceof KeyboardEvent)
      emit('pressed', at.dataset.step!)
    }
    const activate = onPressKey(press)
    const keyed = (event: KeyboardEvent): void => {
      if (arranged.keyed(event) || !reaching(event.target, 'step')) return
      activate(event)
    }
    arranged.redrawing(redrawn)
    addressed(command)
    return () => {
      const overlay = arranged.expanded.value ? dialog.content(true) : undefined
      const parts = PARTS({ expanded: arranged.expanded.value, windowed: props.windowed })
      return (
        <div
          {...overlay}
          class={parts.frame()}
          ref={arranged.overlay}
          style={overlay ? [overlay.style, RAISED] : undefined}
        >
          {command.drawn(run.bands(), run.open.value)}
          <div class={parts.scroll()}>
            <div
              class={parts.plate()}
              innerHTML={plate.analysisGraph(plan.value)}
              onClick={(event: MouseEvent) => {
                if (!arranged.clicked(event)) press(event)
              }}
              onFocusin={reach}
              onFocusout={leave}
              onKeydown={keyed}
              onPointerdown={(event: PointerEvent) => {
                reach(event)
                arranged.held(event)
              }}
              onPointerleave={leave}
              onPointermove={(event: PointerEvent) => {
                reach(event)
                arranged.moved(event)
              }}
              ref={frame}
              style={props.windowed ? undefined : { width: `${plan.value.width}px` }}
            />
          </div>
          {key(used(plan.value))}
          {controls(arranged, dialog, props.windowed)}
          {cards() ? card.shown(step => stepCard(step, plan.value, card)) : null}
        </div>
      )
    }
  }
})
