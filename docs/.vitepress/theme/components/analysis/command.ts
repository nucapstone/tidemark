import { DURATIONS, EASED }                         from '@tidemark/kit/drawing'
import { useIntervalFn, usePreferredReducedMotion } from '@vueuse/core'
import { type VNode, computed, h, ref, useId }      from 'vue'

const RETURN = '<svg viewBox="0 0 16 16" aria-hidden="true">'
  + '<path d="M12.5 3.5 V8.5 Q12.5 10 11 10 H4.2 M6.8 7.4 L4.2 10 L6.8 12.6"/></svg>'
const WRONG  = '<svg viewBox="0 0 16 16" aria-hidden="true">'
  + '<circle cx="8" cy="8" r="6.6"/><path d="M5.6 5.6 L10.4 10.4 M10.4 5.6 L5.6 10.4"/></svg>'

/**
 * The command line over the analysis graph, which writes `tidemark run` and
 * the step a reader types, Tab or the right arrow taking the step the typed
 * letters begin, and runs it on return, every step where nothing is typed, as
 * the command does. A name the graph does not declare draws a red mark on the
 * line and shakes, and says so to a screen reader alone, since the line holds
 * no words of its own.
 *
 * Args:
 *   names : Every step the graph declares, which the line completes from.
 *   run   : What return calls, with the step typed or nothing where none is.
 */
export class Command {
  readonly id      = useId()
  readonly invalid = ref(false)
  readonly said    = ref('')
  readonly typed   = ref('')

  /**
   * The step the typed letters begin, first in name order, which return takes
   * as written only once it has been completed.
   */
  readonly completion = computed(() => this.typed.value
    ? this.#names.find(name => name.startsWith(this.typed.value) && name !== this.typed.value) ?? ''
    : '')

  readonly #entry  = ref<HTMLElement>()
  readonly #field  = ref<HTMLInputElement>()
  #focusing        = false
  readonly #motion = usePreferredReducedMotion()
  readonly #names  : readonly string[]
  readonly #run    : (name?: string) => void
  readonly #typing = useIntervalFn(() => { this.#type() }, DURATIONS.type, { immediate: false })
  readonly #widest : number
  #writing         = ''

  constructor(names: readonly string[], run: (name?: string) => void) {
    this.#names  = names.toSorted()
    this.#run    = run
    this.#widest = Math.max(0, ...names.map(name => name.length))
  }

  readonly clear = (): void => {
    this.invalid.value = false
    this.said.value    = ''
  }

  /**
   * Takes the step the typed letters begin on Tab or the right arrow while the
   * caret stands at the end, and runs the line on return.
   */
  readonly keyed = (event: KeyboardEvent): void => {
    const field = event.target as HTMLInputElement
    const ended = field.selectionStart === field.value.length
    if (['Tab', 'ArrowRight'].includes(event.key) && this.completion.value && ended) {
      event.preventDefault()
      this.typed.value = this.completion.value
      this.clear()
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      this.submit()
    }
  }

  /**
   * Runs the line, or marks it where the typed name is one the graph does not
   * declare.
   */
  readonly submit = (): void => {
    const name = this.typed.value.trim()
    if (name && !this.#names.includes(name)) {
      this.#refuse(name)
      return
    }
    this.clear()
    this.#run(name || undefined)
  }

  readonly typedIn = (event: Event): void => {
    this.typed.value = (event.target as HTMLInputElement).value
    this.clear()
  }

  /**
   * Types `name` onto the line a letter at a time, or at once for a reader who
   * prefers reduced motion. A press from the keyboard leaves the caret after
   * the name ready for return, whereas a pointer's press leaves the focus where
   * it was, so the card the pointer opened stays up and the return button runs
   * the line.
   *
   * Args:
   *   name     : The step pressed.
   *   focusing : Whether the press came from the keyboard.
   */
  readonly write = (name: string, focusing: boolean): void => {
    this.#typing.pause()
    this.clear()
    this.#focusing   = focusing
    this.#writing    = name
    this.typed.value = this.#motion.value === 'reduce' ? name : ''
    if (this.typed.value === name) this.#written()
    else this.#typing.resume()
  }

  /**
   * The line as the page draws it, its words over the bands a run lays behind
   * them.
   *
   * Args:
   *   bands   : The strip a run fills, laid behind the words.
   *   running : Whether a run is playing, which holds the typed step still.
   */
  drawn(bands: VNode, running: boolean): VNode {
    const rest = this.completion.value.slice(this.typed.value.length)
    return h('div', {
      'aria-label'   : 'The command line',
      class          : 'tm-dag-line',
      'data-invalid' : this.invalid.value ? '' : undefined,
      role           : 'group'
    }, [
      bands,
      h('span', { 'aria-hidden': 'true', class: 'tm-dag-line-prompt' }, '$'),
      h('span', { class: 'tm-dag-line-said' }, 'tidemark run'),
      h('span', { class: 'tm-dag-line-entry', ref: this.#entry, style: { width: `${this.#widest + 1}ch` } }, [
        h('span', { 'aria-hidden': 'true', class: 'tm-dag-line-ghost' }, [
          h('span', { class: 'tm-dag-line-written' }, this.typed.value),
          rest
        ]),
        h('input', {
          'aria-describedby' : this.id,
          'aria-invalid'     : this.invalid.value ? 'true' : undefined,
          'aria-label'       : 'The step to run',
          autocomplete       : 'off',
          class              : 'tm-dag-line-field',
          onInput            : this.typedIn,
          onKeydown          : this.keyed,
          readonly           : running,
          ref                : this.#field,
          spellcheck         : false,
          value              : this.typed.value
        })
      ]),
      h('span', { class: 'tm-dag-line-mark', innerHTML: WRONG }),
      h('span', { 'aria-live': 'assertive', class: 'visually-hidden', id: this.id }, this.said.value),
      h('button', {
        'aria-label' : 'Run the command',
        class        : 'tm-dag-line-return',
        innerHTML    : RETURN,
        onClick      : this.submit,
        type         : 'button'
      })
    ])
  }

  readonly #refuse = (name: string): void => {
    this.invalid.value = true
    this.said.value    = `${name} is not a step this graph declares`
    if (this.#motion.value === 'reduce') return
    this.#entry.value?.animate(
      [0, -4, 4, -3, 2, 0].map(x => ({ transform: `translateX(${x}px)` })),
      { duration: DURATIONS.shake, easing: EASED }
    )
  }

  readonly #type = (): void => {
    this.typed.value = this.#writing.slice(0, this.typed.value.length + 1)
    if (this.typed.value !== this.#writing) return
    this.#typing.pause()
    this.#written()
  }

  readonly #written = (): void => {
    if (this.#focusing) this.#field.value?.focus({ preventScroll: true })
  }
}
