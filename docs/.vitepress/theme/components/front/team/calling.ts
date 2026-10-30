import { touching }                                 from '@tidemark/kit/chrome'
import { DURATIONS, PAUSES }                        from '@tidemark/kit/drawing'
import {
  onClickOutside,
  usePreferredReducedMotion,
  useTimeout,
  useTimeoutFn
} from '@vueuse/core'
import { computed, shallowRef, watchEffect } from 'vue'

import * as stage from '../../../../lib/shared/front/team/stage.ts'

/**
 * The state each key sets the section at, the arrows bringing one side out or
 * the other and Escape setting the badge back alone.
 */
const KEYS: Readonly<Record<string, stage.State>> = {
  ArrowLeft  : 'authors',
  ArrowRight : 'partners',
  Escape     : 'rest'
}

/**
 * How the roll call answers a reader. The section opens on the badge alone. A
 * pointer resting on one column of the badge's names, a tap there, or the
 * keyboard reaching it brings that column's side out from behind the badge,
 * folding the other side away, and a pointer resting on one name lights its
 * party as well. A pointer resting on a party once its side has come out, a
 * tap on it, or the keyboard reaching a link inside it holds that party, so
 * the badge's rim reads its role and place and a teammate's coin turns over
 * to the marks of their profiles, which answer a pointer only once the coin
 * has landed. The roll call marks the reading the rim shows, the party held or
 * lit or else the affiliation, and hides every other, while every other
 * party eases back. A pointer leaving the section, a click outside it, or
 * Escape sets the badge back alone, and the arrow keys swap the two sides. A
 * long move is carried in legs a beat apart, which a reader who prefers
 * reduced motion takes at once.
 *
 * Args:
 *   layout: Where each party stands, and which side it comes out on.
 */
export class Calling {
  readonly carried = computed(() => this.#motion.value !== 'reduce')
  readonly from    = shallowRef<stage.State>('rest')
  readonly held    = shallowRef<number | null>(null)
  readonly lit     = shallowRef<number | null>(null)
  readonly open    = shallowRef<stage.State>('rest')
  readonly openers = { authors: shallowRef<HTMLElement>(), partners: shallowRef<HTMLElement>() }
  readonly root    = shallowRef<HTMLElement>()
  readonly said    = computed(() => String(this.held.value ?? this.lit.value ?? 'rest'))

  readonly #folding    = useTimeoutFn(() => { this.show('rest') }, PAUSES.fold, { immediate: false })
  readonly #holding    = useTimeoutFn((index: number) => {
    this.#waiting = null
    this.hold(index)
  }, PAUSES.hold, { immediate: false })
  readonly #landing    = useTimeout(PAUSES.land, { controls: true, immediate: false })
  readonly #letting    = useTimeoutFn(() => { this.hold(null) }, PAUSES.reach, { immediate: false })
  readonly #lighting   = useTimeoutFn((index: number) => {
    this.show(this.#layout.sideOf(index))
    this.lit.value = index
  }, PAUSES.side, { immediate: false })
  readonly #opening    = useTimeoutFn((side: stage.Side) => {
    this.show(side)
  }, PAUSES.side, { immediate: false })
  readonly #settling   = useTimeout(DURATIONS.zoom + PAUSES.beat, { controls: true, immediate: false })
  readonly #unlighting = useTimeoutFn(() => { this.lit.value = null }, PAUSES.reach, { immediate: false })

  readonly #layout: stage.Stage
  readonly #motion = usePreferredReducedMotion()

  #waiting: number | null = null

  constructor(layout: stage.Stage) {
    this.#layout = layout
    onClickOutside(this.root, () => { this.show('rest') })
    watchEffect(() => {
      for (const reading of this.root.value?.querySelectorAll<SVGElement>('[data-say]') ?? []) {
        reading.toggleAttribute('data-shown', reading.dataset.say === this.said.value)
      }
    })
  }

  /**
   * What the name of the party at `index` in a column of the badge takes,
   * marked as a name the column calls and as lit while its party is, so a
   * pointer resting on it brings its side out and lights the party, and a
   * pointer leaving it lets the party lit go a beat later unless it rests on
   * another name.
   */
  call(index: number): Record<string, unknown> {
    return {
      'data-call'    : '',
      'data-lit'     : this.lit.value === index || this.held.value === index ? '' : undefined,
      onPointerenter : (event: PointerEvent) => {
        if (touching(event)) return
        this.#unlighting.stop()
        this.#lighting.start(index)
      },
      onPointerleave : () => {
        this.#lighting.stop()
        this.#unlighting.start()
      }
    }
  }

  /**
   * Holds the party at `index`, or lets the party held go where `index` is
   * none, so a held teammate's coin turns over and lands a while later.
   */
  hold(index: number | null): void {
    if (this.held.value === index) return
    this.held.value = index
    if (index === null) this.#landing.stop()
    else this.#landing.start()
  }

  /**
   * What the coin of the party at `index` takes, meaning whether it is held,
   * landed, or lit, or eased back while the badge reads out another party,
   * beside the handlers that hold it from the pointer, a tap, and the
   * keyboard's focus.
   */
  member(index: number): Record<string, unknown> {
    const held = this.held.value === index
    const lit  = this.lit.value === index
    return {
      'data-dimmed'  : this.said.value !== 'rest' && !held && !lit ? '' : undefined,
      'data-held'    : held ? '' : undefined,
      'data-landed'  : held && this.#landing.ready.value ? '' : undefined,
      'data-lit'     : lit ? '' : undefined,
      onClick        : (event: MouseEvent) => { this.#press(event, index) },
      onFocusin      : () => {
        this.show(this.#layout.sideOf(index))
        this.hold(index)
      },
      onFocusout     : (event: FocusEvent) => {
        const within = (event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)
        if (!within && this.held.value === index) this.hold(null)
      },
      onPointerenter : (event: PointerEvent) => { this.#rest(event, index) },
      onPointerleave : (event: PointerEvent) => {
        if (touching(event)) return
        this.#holding.stop()
        this.#waiting = null
        this.#letting.start()
      },
      onPointermove  : (event: PointerEvent) => { this.#rest(event, index) }
    }
  }

  /**
   * What the button that brings out the coins on `side` takes, so a pointer
   * resting on it, a press, or the keyboard's focus brings them out.
   */
  opener(side: stage.Side): Record<string, unknown> {
    return {
      'aria-expanded' : String(this.open.value === side),
      onClick         : () => { this.show(side) },
      onFocus         : () => { this.show(side) },
      onPointerenter  : (event: PointerEvent) => { if (!touching(event)) this.#opening.start(side) },
      onPointerleave  : () => { this.#opening.stop() },
      ref             : this.openers[side]
    }
  }

  /**
   * What the section's root takes, meaning the state it stands at, the state
   * it last stood at, and what its badge's rim reads, beside the handlers that
   * fold it back once the pointer leaves and move it from the keyboard.
   */
  get rooted(): Record<string, unknown> {
    return {
      'data-from'    : this.from.value,
      'data-open'    : this.open.value,
      'data-said'    : this.said.value,
      onKeydown      : this.#key,
      onPointerenter : () => { this.#folding.stop() },
      onPointerleave : (event: PointerEvent) => { if (!touching(event)) this.#folding.start() },
      ref            : this.root
    }
  }

  /**
   * Sets the section at `state`, letting go whatever party was held or lit,
   * so no party is held again until the side coming out has nearly reached
   * its place.
   */
  show(state: stage.State): void {
    if (this.open.value === state) return
    this.from.value = this.open.value
    this.open.value = state
    this.#settling.start()
    this.#holding.stop()
    this.#waiting   = null
    this.lit.value  = null
    this.hold(null)
  }

  /**
   * Moves the section from the keyboard, bringing a side out and the focus
   * onto its button for an arrow, and for Escape the focus back onto the
   * button of the side that was out before the badge stands alone.
   */
  readonly #key = (event: KeyboardEvent): void => {
    const state = KEYS[event.key]
    if (!state) return
    event.preventDefault()
    const back = state === 'rest' ? this.open.value : state
    if (back !== 'rest') this.openers[back].value?.focus({ preventScroll: true })
    this.show(state)
  }

  /**
   * Holds the party at `index` on a tap or a click that lands on it while it
   * is not held, so a tap on a link follows it only once its party shows what
   * the link opens.
   */
  #press(event: MouseEvent, index: number): void {
    if (this.held.value === index) return
    if (touching(event) && (event.target as Element).closest('a')) event.preventDefault()
    this.hold(index)
  }

  /**
   * Waits for a pointer resting on the party at `index` to rest there a beat
   * before holding it, once its side has nearly reached its place, so a side
   * coming out under a resting pointer holds none of its parties until the
   * pointer moves on one.
   */
  #rest(event: PointerEvent, index: number): void {
    if (touching(event) || !this.#settling.ready.value) return
    this.#letting.stop()
    if (this.held.value === index || this.#waiting === index) return
    this.#waiting = index
    this.#holding.start(index)
  }
}
