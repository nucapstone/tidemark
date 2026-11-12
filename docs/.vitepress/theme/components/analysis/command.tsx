import { DURATIONS, EASED, flag }                   from '@tidemark/kit/drawing'
import { useIntervalFn, usePreferredReducedMotion } from '@vueuse/core'
import { tv }                                       from 'tailwind-variants/lite'
import { type VNode, computed, ref, useId }         from 'vue'

/**
 * The command line's parts, a raised strip with a rule in the link's hue down
 * its left edge, which a name the graph does not declare turns to the default
 * theme's danger red: the prompt, the subcommand, the slot the step is typed
 * into, holding the longest name the graph declares so a name typed in or
 * completed never moves the mark or the return beside it, the mark a refused
 * name grows in, and the return. On a phone's column the line sets its words
 * a size smaller, so the longest name and the return still fit on the one
 * line.
 */
const PARTS = tv({
  slots: {
    entry   : 'relative z-1 flex-none',
    glyph   : 'size-16 pen-vp-danger stroke-1.7',
    prompt  : 'relative z-1 text-quiet',
    said    : 'relative z-1 whitespace-nowrap text-ink',
    ghost   : 'pointer-events-none absolute inset-x-0 top-0 border-y-1.5 border-transparent py-1 font-700 whitespace-pre text-quiet',
    turn    : 'size-15 fill-none stroke-current stroke-1.6',
    written : 'invisible',

    base: [
      'group relative mb-12.8 flex min-h-44 items-center gap-8.8 overflow-hidden rounded-8 bg-elevated py-5.6 pr-6.4',
      'pl-15.2 font-numerals text-13.12/1.5 shadow-railed data-invalid:shadow-refused',
      '@max-380:gap-6.4 @max-380:pl-12 @max-380:text-11.52'
    ],
    field: [
      'relative w-full border-0 border-y-1.5 edge-link/45 border-t-transparent bg-transparent py-1 font-700 text-link caret-link',
      'outline-none group-data-invalid:border-b-vp-danger read-only:caret-transparent focus:border-b-link',
      'group-data-invalid:text-vp-danger group-data-invalid:caret-vp-danger motion-safe:transition-colors',
      'motion-safe:duration-hover'
    ],
    mark: [
      'relative z-1 grid size-18 flex-none scale-50 place-items-center opacity-0 group-data-invalid:scale-100',
      'group-data-invalid:opacity-100 motion-safe:transition motion-safe:duration-move'
    ],
    send: [
      'relative z-1 ml-auto grid size-30 flex-none cursor-pointer place-items-center rounded-6 border-0 elevated-link/12 p-0',
      'text-link hover:elevated-link/22 focus-visible:focus-ring motion-safe:transition-colors motion-safe:duration-hover'
    ]
  }
})()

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
    return (
      <div aria-label='The command line' class={PARTS.base()} data-invalid={flag(this.invalid.value)} role='group'>
        {bands}
        <span aria-hidden='true' class={PARTS.prompt()}>$</span>
        <span class={PARTS.said()}>tidemark run</span>
        <span class={PARTS.entry()} ref={this.#entry} style={{ width: `${this.#widest + 1}ch` }}>
          <span aria-hidden='true' class={PARTS.ghost()}>
            <span class={PARTS.written()}>{this.typed.value}</span>
            {rest}
          </span>
          <input
            aria-describedby={this.id}
            aria-invalid={this.invalid.value ? 'true' : undefined}
            aria-label='The step to run'
            autocomplete='off'
            class={PARTS.field()}
            onInput={this.typedIn}
            onKeydown={this.keyed}
            readonly={running}
            ref={this.#field}
            spellcheck={false}
            value={this.typed.value}
          />
        </span>
        <span class={PARTS.mark()}>
          <svg aria-hidden='true' class={PARTS.glyph()} stroke-linecap='round' viewBox='0 0 16 16'>
            <circle cx='8' cy='8' r='6.6' />
            <path d='M5.6 5.6 L10.4 10.4 M10.4 5.6 L5.6 10.4' />
          </svg>
        </span>
        <span aria-live='assertive' class='visually-hidden' id={this.id}>{this.said.value}</span>
        <button aria-label='Run the command' class={PARTS.send()} onClick={this.submit} type='button'>
          <svg aria-hidden='true' class={PARTS.turn()} stroke-linecap='round' stroke-linejoin='round' viewBox='0 0 16 16'>
            <path d='M12.5 3.5 V8.5 Q12.5 10 11 10 H4.2 M6.8 7.4 L4.2 10 L6.8 12.6' />
          </svg>
        </button>
      </div>
    )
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
