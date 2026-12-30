import { reaching } from '@tidemark/kit/chrome'
import { Dialog } from '@tidemark/kit/controls'
import { DURATIONS, EASED } from '@tidemark/kit/drawing'
import { useMotion } from '@tidemark/kit/motion'
import { useEventListener, useScrollLock } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'

import * as plate from '../../../lib/shared/analysis/plate.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'

/**
 * A press held on a step, which drags the step up or down its column once
 * the pointer has moved `drag.slack`, from how far the step stood moved as it
 * was pressed and at the scale the drawing stands at on the page.
 */
interface Drag {
  by: number
  from: number
  moved: boolean
  name: string
  scale: number
}

const OPENING = new Set(['Enter', ' '])

/**
 * Glides each box from where the plate drew it last to where it stands now,
 * and each step's open control with the right end of its box, which moves
 * apart from the left as the box opens, then fades the edges in behind them.
 *
 * Args:
 *   drawn  : The element holding the drawing.
 *   before : The plan the plate drew last.
 *   now    : The plan it draws now.
 */
function glided(drawn: SVGSVGElement, before: analysis.Laid, now: analysis.Laid): void {
  const toggles = [...drawn.querySelectorAll<SVGElement>('[data-toggle]')].map(
    toggle => [toggle, toggle.dataset.toggle!, 'right'] as const
  )
  const moving = [...plate.boxesIn(drawn).map(([box, name]) => [box, name, 'left'] as const), ...toggles]
  moving.forEach(([box, name, side]) => {
    const was = before.at.get(name)
    const is = now.at.get(name)!
    if (!was || (was[side] === is[side] && was.y === is.y)) return
    box.animate([{ transform: `translate(${was[side] - is[side]}px, ${was.y - is.y}px)` }, { transform: 'none' }], {
      duration: DURATIONS.move,
      easing: EASED
    })
  })
  drawn.querySelectorAll<SVGElement>('[data-from]').forEach(edge => {
    edge.animate([{ opacity: 0 }, {}], { duration: DURATIONS.move, easing: EASED })
  })
}

/**
 * The steps a reader has opened into their process and moved up or down their
 * column, and whether the graph stands expanded over the window, beside the
 * graph laid out with them. A drag or Alt with the up or down arrow moves a
 * step, and `reset` sets every moved step back. `expand` lays the graph over
 * the whole window, each step telling its summary beneath its name beside the
 * control at its right end that opens the step and closes it, scrolled down
 * to the highest box in view past the lanes standing above the boxes, holds
 * the page still behind it by locking the scroll on the document's root
 * element, which the site's search leaves alone as it unlocks its own, and
 * sets the rest of the page inert, so Tab keeps to the controls inside
 * `overlay`, until `expand` again or Escape minimizes it, closing every open
 * step and handing the focus back to the control that expands it. Each time the plate is drawn again, the focus
 * returns to the control or the step that held it, and each box glides from
 * where it stood unless the site's drawings hold, a drag is moving it, or the
 * graph has just expanded or minimized. `frame` holds the element the drawing
 * is set into, and `overlay` the element laid over the window.
 */
export class Arranged {
  readonly expanded = ref(false)
  readonly frame = ref<HTMLElement>()
  readonly overlay = ref<HTMLElement>()
  readonly opened = shallowRef<ReadonlySet<string>>(new Set())
  readonly pins = shallowRef<ReadonlyMap<string, number>>(new Map())
  readonly plan = computed(() =>
    analysis.laid(analysis.STEPS, undefined, {
      opened: this.opened.value,
      pins: this.pins.value,
      told: this.expanded.value
    })
  )

  #drag: Drag | null = null
  #dragged = false

  constructor() {
    useEventListener('pointerup', () => {
      this.#dragged = this.#drag?.moved ?? false
      this.#drag = null
    })
    useEventListener('pointercancel', () => {
      this.#dragged = false
      this.#drag = null
    })
    useEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.expanded.value) this.#show(false)
    })
    // VitePress search locks `body.style.overflow`; locking `documentElement` avoids colliding with it.
    const locked = useScrollLock(() => (typeof document === 'undefined' ? null : document.documentElement))
    // Lock the root first so the dialog detects the lock and skips its own overflow styles.
    watch(
      this.expanded,
      held => {
        locked.value = held
      },
      { flush: 'sync' }
    )
    watch(
      this.expanded,
      held => {
        if (!held && this.opened.value.size > 0) this.opened.value = new Set()
        const scroll = this.frame.value?.parentElement
        if (held && scroll) scroll.scrollTo({ left: 0, top: this.#first(scroll.clientWidth) })
      },
      { flush: 'post' }
    )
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
    const taken = switched !== null || this.#dragged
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
    const at = reaching(event.target, 'step')
    const svg = this.#drawn()
    if (!at || !svg || event.button !== 0) return
    const name = at.dataset.step!
    const width = this.plan.value.width
    this.#drag = {
      by: this.#moved(name),
      from: event.clientY,
      moved: false,
      name,
      scale: width / (svg.getBoundingClientRect().width || width)
    }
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
    const at = reaching(event.target, 'step')
    if (switched && OPENING.has(event.key)) this.toggle(switched.dataset.toggle!)
    else if (at && event.altKey && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const name = at.dataset.step!
      this.#pin(name, this.#moved(name) + (event.key === 'ArrowUp' ? -1 : 1) * this.plan.value.graph.drag.step)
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
    this.#pin(drag.name, drag.by + (event.clientY - drag.from) * drag.scale)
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
   * Traps focus in the expanded graph. The trigger stays inside the overlay,
   * where the dialog skips it when returning focus, so focus it after the
   * graph has returned to the page.
   */
  useDialog(): Dialog {
    return new Dialog(this.expanded, {
      ariaLabel: 'Analysis graph',
      closeOnInteractOutside: false,
      initialFocusEl: this.#trigger,
      restoreFocus: false
    })
  }

  /**
   * Hands the focus back and glides the boxes each time the plate is drawn
   * again, then calls `redrawn` on the drawing.
   */
  redrawing(redrawn: (drawn: SVGSVGElement) => void): void {
    const motion = useMotion()
    let again: string | null = null
    watch(
      this.plan,
      () => {
        const focused = document.activeElement instanceof SVGElement ? document.activeElement : null
        again = focused?.dataset.toggle
          ? `[data-toggle="${focused.dataset.toggle}"]`
          : focused?.dataset.step
            ? `[data-step="${focused.dataset.step}"]`
            : null
      },
      { flush: 'pre' }
    )
    watch(
      [this.plan, this.expanded],
      ([now, expanded], [before, wasExpanded]) => {
        const svg = this.#drawn()
        if (!svg) return
        if (wasExpanded && !expanded) this.#trigger()?.focus({ preventScroll: true })
        else if (again) svg.querySelector<SVGElement>(again)?.focus({ preventScroll: true })
        redrawn(svg)
        if (!motion.paused.value && !this.#drag?.moved && now.told.size === before.told.size) glided(svg, before, now)
      },
      { flush: 'post' }
    )
  }

  /**
   * The top the expanded graph scrolls to, `plate.top` above the highest box
   * standing within `wide` of the plate's left, or of any box where none does.
   */
  readonly #first = (wide: number): number => {
    const seats = [...this.plan.value.at.values()]
    const shown = seats.filter(seat => seat.left < wide)
    return Math.min(...(shown.length > 0 ? shown : seats).map(seat => seat.y)) - this.plan.value.graph.plate.top
  }

  readonly #drawn = (): SVGSVGElement | null => this.frame.value?.querySelector('svg') ?? null

  readonly #moved = (name: string): number => this.plan.value.moved.get(name)!

  /**
   * Pins the named step `by` below its top in the free layout, then holds the
   * pin at the offset the step took, which stops short of `by` where the step
   * would rise above the highest top the free layout sets.
   */
  readonly #pin = (name: string, by: number): void => {
    this.pins.value = new Map(this.pins.value).set(name, by)
    const took = this.#moved(name)
    if (took !== by) this.pins.value = new Map(this.pins.value).set(name, took)
  }

  readonly #trigger = (): HTMLElement | null => this.overlay.value?.querySelector<HTMLElement>('[data-expand]') ?? null

  /**
   * Expands the graph or minimizes it, closing every open step on the way
   * back to the page, which opens none, and leaving the plan as it stands
   * where nothing changes, as on Escape over the page.
   */
  readonly #show = (held: boolean): void => {
    this.expanded.value = held
    if (!held && this.opened.value.size > 0) this.opened.value = new Set()
  }
}
