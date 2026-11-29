import { reaching }                   from '@tidemark/kit/chrome'
import { DURATIONS, EASED }           from '@tidemark/kit/drawing'
import { useMotion }                  from '@tidemark/kit/motion'
import { useEventListener }           from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'

import * as plate    from '../../../lib/shared/analysis/plate.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'

/**
 * A press held on a step, which drags the step up or down its column once
 * the pointer has moved `drag.slack`, from the top the step held as it was
 * pressed and at the scale the drawing stands at on the page.
 */
interface Drag {
  from  : number
  moved : boolean
  name  : string
  scale : number
  top   : number
}

const OPENING = new Set(['Enter', ' '])

/**
 * Glides each box and each step's open control from where the plate drew it
 * last to where it stands now, and fades the edges in behind them.
 *
 * Args:
 *   drawn  : The element holding the drawing.
 *   before : The plan the plate drew last.
 *   now    : The plan it draws now.
 */
function glided(drawn: SVGSVGElement, before: analysis.Laid, now: analysis.Laid): void {
  const toggles = [...drawn.querySelectorAll<SVGElement>('[data-toggle]')].map(toggle => [toggle, toggle.dataset.toggle!] as const)
  const moving  = [...plate.boxesIn(drawn), ...toggles]
  moving.forEach(([box, name]) => {
    const was = before.at.get(name)
    const is  = now.at.get(name)!
    if (!was || (was.left === is.left && was.y === is.y)) return
    box.animate(
      [{ transform: `translate(${was.left - is.left}px, ${was.y - is.y}px)` }, { transform: 'none' }],
      { duration: DURATIONS.move, easing: EASED }
    )
  })
  drawn.querySelectorAll<SVGElement>('[data-from]').forEach(edge => {
    edge.animate([{ opacity: 0 }, {}], { duration: DURATIONS.move, easing: EASED })
  })
}

/**
 * The steps a reader has opened into their process and moved up or down their
 * column, beside the graph laid out with them. The control at a step's right
 * end opens the step and closes it, a drag or Alt with the up or down arrow
 * moves it, and `reset` sets every moved step back. Each time the plate is
 * drawn again, the focus returns to the control or the step that held it, and
 * each box glides from where it stood unless the site's drawings hold or a
 * drag is moving it. `frame` holds the element the drawing is set into.
 */
export class Arranged {
  readonly frame  = ref<HTMLElement>()
  readonly opened = shallowRef<ReadonlySet<string>>(new Set())
  readonly pins   = shallowRef<ReadonlyMap<string, number>>(new Map())
  readonly plan   = computed(() =>
    analysis.laid(analysis.STEPS, undefined, { opened: this.opened.value, pins: this.pins.value }))

  #drag: Drag | null = null
  #dragged           = false

  constructor() {
    useEventListener(['pointercancel', 'pointerup'], () => {
      this.#dragged = this.#drag?.moved ?? false
      this.#drag    = null
    })
  }

  /**
   * Takes a click on a step's control, opening or closing the step, or the
   * click ending a drag.
   *
   * Returns:
   *   Whether it took the click, so the click presses no step.
   */
  readonly clicked = (event: MouseEvent): boolean => {
    const switched = reaching(event.target, 'toggle')
    const taken    = switched !== null || this.#dragged
    if (switched) this.toggle(switched.dataset.toggle!)
    this.#dragged = false
    return taken
  }

  /**
   * Starts a drag where the main button presses a step, which a press on a
   * step's control never reaches, since the control stands beside the step
   * rather than inside it.
   */
  readonly held = (event: PointerEvent): void => {
    const at  = reaching(event.target, 'step')
    const svg = this.#drawn()
    if (!at || !svg || event.button !== 0) return
    const name  = at.dataset.step!
    const width = this.plan.value.width
    this.#drag  = { from: event.clientY, moved: false, name, scale: width / (svg.getBoundingClientRect().width || width), top: this.#top(name) }
  }

  /**
   * Takes Enter or Space on a step's control, opening or closing the step, and
   * Alt with the up or down arrow on a step, moving it a step up or down.
   *
   * Returns:
   *   Whether it took the key, so the key presses no step.
   */
  readonly keyed = (event: KeyboardEvent): boolean => {
    const switched = reaching(event.target, 'toggle')
    const at       = reaching(event.target, 'step')
    if (switched && OPENING.has(event.key)) this.toggle(switched.dataset.toggle!)
    else if (at && event.altKey && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const name = at.dataset.step!
      this.#pin(name, this.#top(name) + (event.key === 'ArrowUp' ? -1 : 1) * this.plan.value.graph.drag.step)
    } else return false
    event.preventDefault()
    return true
  }

  /**
   * Moves the step a drag holds once the pointer has moved past the slack,
   * holding the pointer until it lets go.
   */
  readonly moved = (event: PointerEvent): void => {
    const drag = this.#drag
    if (!drag || (!drag.moved && Math.abs(event.clientY - drag.from) < this.plan.value.graph.drag.slack)) return
    if (!drag.moved) this.frame.value?.setPointerCapture(event.pointerId)
    drag.moved = true
    event.preventDefault()
    this.#pin(drag.name, drag.top + (event.clientY - drag.from) * drag.scale)
  }

  readonly reset = (): void => {
    this.pins.value = new Map()
  }

  readonly toggle = (name: string): void => {
    const now = new Set(this.opened.value)
    if (!now.delete(name)) now.add(name)
    this.opened.value = now
  }

  /**
   * Hands the focus back and glides the boxes each time the plate is drawn
   * again, then calls `redrawn` on the drawing.
   */
  redrawing(redrawn: (drawn: SVGSVGElement) => void): void {
    const motion             = useMotion()
    let again: string | null = null
    watch(this.plan, () => {
      const focused = document.activeElement instanceof SVGElement ? document.activeElement : null
      again         = focused?.dataset.toggle
        ? `[data-toggle="${focused.dataset.toggle}"]`
        : focused?.dataset.step ? `[data-step="${focused.dataset.step}"]` : null
    }, { flush: 'pre' })
    watch(this.plan, (now, before) => {
      const svg = this.#drawn()
      if (!svg) return
      if (again) svg.querySelector<SVGElement>(again)?.focus({ preventScroll: true })
      redrawn(svg)
      if (!motion.paused.value && !this.#drag?.moved) glided(svg, before, now)
    }, { flush: 'post' })
  }

  readonly #drawn = (): SVGSVGElement | null => this.frame.value?.querySelector('svg') ?? null

  readonly #pin = (name: string, top: number): void => {
    this.pins.value = new Map(this.pins.value).set(name, top)
  }

  readonly #top = (name: string): number => this.plan.value.at.get(name)!.y - this.plan.value.lift
}
