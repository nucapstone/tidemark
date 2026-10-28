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
  computed,
  reactive,
  ref,
  shallowRef,
  useId,
  watch
} from 'vue'

import { placement } from './seating.ts'

type Mark = HTMLElement | SVGElement

// A type, since `mergeProps` takes an object with an index signature, which no interface has.
type Seated = {
  class        : string
  'data-above' : '' | undefined
  id           : string
  ref          : Ref<HTMLElement | undefined>
  role         : string
  style        : { left: string, top: string }
}

/**
 * The attribute the mark of an open card carries, which a sheet reads to hold
 * the mark grown while its card is up.
 */
export const OPEN = 'data-open'
/**
 * The window's size, read once for every card on the page.
 */
const useRoom = createSharedComposable(useWindowSize)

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
  readonly #room     = reactive(useRoom())
  readonly #shutting : ReturnType<typeof useTimeoutFn>

  /**
   * Where the card stands in the window, beside its mark and wholly on the
   * screen.
   */
  readonly seat = computed(() => placement(this.#reached, this.#measured, this.#room))

  constructor(shut: number) {
    this.#shutting = useTimeoutFn(() => {
      this.held.value = undefined
      this.mark.value = undefined
    }, shut, { immediate: false })
    watch([this.mark, this.panel], () => {
      this.#reached.update()
      this.#measured.update()
    }, { flush: 'post' })
    useEventListener(this.mark, 'transitionend', () => { this.#reached.update() })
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
   * class through `mergeProps`.
   */
  get seated(): Seated {
    const { above, left, top } = this.seat.value
    return {
      class        : 'tm-card tm-card-seated',
      'data-above' : above ? '' : undefined,
      id           : this.id,
      ref          : this.panel,
      role         : 'tooltip',
      style        : { left: `${left}px`, top: `${top}px` }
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
