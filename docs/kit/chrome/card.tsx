import {
  createSharedComposable,
  useElementBounding,
  useEventListener,
  useTimeoutFn,
  useWindowSize
} from '@vueuse/core'
import {
  type Ref,
  Teleport,
  Transition,
  type VNode,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useId,
  watch
} from 'vue'

import { flag }                                                     from '../drawing/svg.ts'
import { type Placing, type Seat, type Standing, seated, seating } from './seating.ts'

type Mark = HTMLElement | SVGElement

// A type, since `mergeProps` takes an object with an index signature, which no interface has.
type Seated = {
  class        : string
  'data-above' : '' | undefined
  id           : string
  ref          : Ref<HTMLElement | undefined>
  role         : string
  style        : { left: string, top: string, visibility?: 'hidden' }
}

/**
 * The attribute the mark of an open card carries, which a sheet reads to hold
 * the mark grown while its card is up.
 */
export const OPEN = 'data-open'
/**
 * The window as a rectangle from its corner, read once for every card on the
 * page.
 */
const useRoom = createSharedComposable(() => reactive({ ...useWindowSize(), x: 0, y: 0 }))

/**
 * A card a reader opens by reaching for a mark, which closes a beat after they
 * leave, so a pointer crossing the gap onto the card keeps it open. It is
 * teleported to the body so no ancestor of the mark can clip it, and it stays
 * seated against the window beside its mark as the page scrolls, the window
 * resizes, the card takes on words of another length, or the mark finishes
 * growing under the reader's pointer.
 *
 * Args:
 *   shut: Milliseconds the card stays up after the reader leaves.
 */
export class Card<T> {
  readonly held  = shallowRef<T>()
  readonly id    = useId()
  readonly mark  = shallowRef<Mark>()
  readonly panel = ref<HTMLElement>()

  readonly #measured = reactive(useElementBounding(this.panel))
  readonly #reached  = reactive(useElementBounding(this.mark))
  readonly #room     = useRoom()
  readonly #placing  = shallowRef<Placing>()
  readonly #shutting : ReturnType<typeof useTimeoutFn>
  /**
   * The mark as Floating UI reads it, through the bounds last measured.
   */
  readonly #standing: Standing = { getBoundingClientRect: () => this.#reached }

  /**
   * Where the card stands in the window, beside its mark and wholly on the
   * screen, seated again whenever the mark moves, the panel takes another
   * size, or the window changes.
   */
  readonly seat = shallowRef<Seat>({ above: false, left: 0, top: 0 })

  constructor(shut: number) {
    this.#shutting = useTimeoutFn(() => {
      this.held.value = undefined
      this.mark.value = undefined
    }, shut, { immediate: false })
    watch([this.mark, this.panel], () => {
      this.#reached.update()
      this.#measured.update()
    }, { flush: 'post' })
    watch(
      [this.panel, this.#placing, this.#reached, () => this.#measured.width, () => this.#measured.height, this.#room],
      () => { void this.#seat() },
      { flush: 'post' }
    )
    useEventListener(this.mark, 'transitionend', () => { this.#reached.update() })
    const dismiss = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && this.held.value !== undefined) this.release()
    }
    useEventListener(this.mark, 'keydown', dismiss)
    useEventListener('keydown', dismiss)
    onMounted(async () => { this.#placing.value = await seating(this.#room) })
  }

  /**
   * What a panel a reader can rest the pointer on takes, so the card stays
   * open while the pointer stands on it and shuts a beat after it leaves.
   */
  get kept() {
    return { onPointerenter: this.hold, onPointerleave: this.release }
  }

  /**
   * What the panel element takes, so the card lays it on the card surface,
   * measures it, seats it, and names it, which a caller merges with its own
   * class through `mergeProps`. A panel opened before Floating UI has loaded
   * is hidden until it can be seated.
   */
  get seated(): Seated {
    const { above, left, top } = this.seat.value
    return {
      class        : 'tm-card tm-card-seated',
      'data-above' : flag(above),
      id           : this.id,
      ref          : this.panel,
      role         : 'tooltip',
      style        : { left: `${left}px`, top: `${top}px`, ...this.#placing.value ? {} : { visibility: 'hidden' } }
    }
  }

  readonly hold = (): void => { this.#shutting.stop() }

  /**
   * Marks whichever element the card opens beside with `OPEN` and with the
   * card as its description, moving both to each new mark and clearing them
   * once the card closes, for marks a page draws from markup rather than
   * renders through Vue.
   */
  marking(): void {
    watch(this.mark, (now, was) => {
      was?.removeAttribute(OPEN)
      was?.removeAttribute('aria-describedby')
      now?.setAttribute(OPEN, '')
      now?.setAttribute('aria-describedby', this.id)
    })
  }

  /**
   * Opens the card on `what` beside `mark`.
   *
   * Args:
   *   what : What the card states.
   *   mark : The element the reader reached for.
   */
  readonly open = (what: T, mark: Mark | undefined): void => {
    this.hold()
    this.held.value = what
    this.mark.value = mark
  }

  readonly release = (): void => { this.#shutting.start() }

  /**
   * Seats the panel beside its mark, which Floating UI settles within the same
   * task, before the window paints the panel where it stood.
   */
  async #seat(): Promise<void> {
    const [panel, placing] = [this.panel.value, this.#placing.value]
    if (panel && placing) this.seat.value = await seated(this.#standing, panel, placing)
  }

  /**
   * The card as the page draws it, easing in while it opens and out once it
   * closes, through the transition the site's sheet names `tm-card`.
   *
   * Args:
   *   drawn: How the card states what it holds.
   */
  readonly shown = (drawn: (what: T) => VNode): VNode => (
    <Teleport to='body'>
      <Transition name='tm-card'>{this.held.value === undefined ? null : drawn(this.held.value)}</Transition>
    </Teleport>
  )
}
