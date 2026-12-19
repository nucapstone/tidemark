import { Tabs }                                          from '@tidemark/kit/controls'
import { onClickOutside, useClipboard, useElementSize }      from '@vueuse/core'
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'

import * as blanks    from '../../../../lib/shared/command/blanks.ts'
import * as commands  from '../../../../lib/shared/command/commands.ts'
import * as sentences from '../../../../lib/shared/command/sentences.ts'

/**
 * What a reader previews in the line while they point at a row, the value the
 * option named `name` would take, or the subcommand an errand would run.
 */
interface Peek {
  name  : string
  value : commands.Setting
}

/**
 * The key the panel keeps its menu of errands under, which no option can take,
 * since every option name opens on a hyphen or a capital.
 */
export const ERRANDS = 'subcommand'
export const NAMED   = new Map(sentences.OFFERED.map(subcommand => [subcommand.name, subcommand]))

/**
 * The shape of the ribbon running from the open blank down to the words it sets
 * in the line, as one filled path in the panel's own coordinates.
 */
function ribbonOf(box: DOMRect, blank: DOMRect, block: DOMRect, words: readonly DOMRect[]): string {
  const from   = words.length > 0 ? Math.min(...words.map(word => word.left)) : blank.left
  const to     = words.length > 0 ? Math.max(...words.map(word => word.right)) : blank.right
  const center = (from + to) / 2 - box.left
  const half   = Math.max(24, (to - from) / 2 + 10)
  const start  = Math.max(8, center - half)
  const end    = Math.min(box.width - 8, center + half)
  const left   = blank.left - box.left
  const right  = blank.right - box.left
  const top    = blank.bottom - box.top - 1
  const bottom = block.top - box.top + 1
  const middle = (top + bottom) / 2
  return `M${left} ${top} C${left} ${middle} ${start} ${middle} ${start} ${bottom} `
    + `L${end} ${bottom} C${end} ${middle} ${right} ${middle} ${right} ${top} Z`
}

/**
 * What the command panel holds, meaning the subcommand a reader has picked, what
 * they have set on it, the folder they have open, the value they are pointing
 * at, and the ribbon joining the open blank to its words, beside every step a
 * reader takes on them.
 */
export class Panel {
  readonly chosen    = ref<commands.Chosen>({})
  readonly clipboard = useClipboard()
  readonly current   = shallowRef(NAMED.get(sentences.TABS[0]!.subcommand)!)
  focusOption        : (() => void) | null = null
  readonly id        = useId()
  readonly opened    = ref<string | null>(null)
  readonly peeked    = shallowRef<Peek | null>(null)
  readonly ribbon    = ref('')
  readonly root      = ref<HTMLElement>()
  readonly tabs      : Tabs
  readonly typing    = ref(false)

  readonly #size = useElementSize(this.root)

  /**
   * Whether a folder is open over the page.
   */
  readonly folded = computed(() => this.opened.value === ERRANDS
    || (this.opened.value !== null && this.optionOf(this.opened.value) !== undefined))

  constructor() {
    this.chosen.value = commands.started(this.current.value)
    this.tabs         = new Tabs(computed({
      get : () => sentences.TABS.some(tab => tab.subcommand === this.current.value.name)
        ? this.current.value.name
        : null,
      set : name => {
        const next = name ? NAMED.get(name) : undefined
        if (next) this.switched(next)
      }
    }), { label: 'Subcommands', panels: false })
    onClickOutside(this.root, () => this.close(false))
    watch([this.opened, this.chosen, this.peeked, this.#size.width], () => this.#draw(), { flush: 'post' })
  }

  /**
   * Closes the open folder, and returns the reader to the blank that opened it
   * where `again` holds.
   */
  close(again = true): void {
    const was = this.opened.value
    this.opened.value = null
    this.peeked.value = null
    if (was && again) void this.refocus(was)
  }

  /**
   * Opens the folder the control named `name` holds, or closes it where it is
   * already open.
   */
  open(name: string): void {
    this.peeked.value = null
    this.opened.value = this.opened.value === name ? null : name
  }

  /**
   * The option of the picked subcommand named `name`.
   */
  optionOf(name: string): commands.Option | undefined {
    return this.current.value.options.find(option => option.name === name)
  }

  /**
   * Sets the value a reader picks, which names or drops a word in a list and
   * leaves its folder open, and closes any other folder.
   */
  pick(option: commands.Option, value: string): void {
    if (blanks.kindOf(option) !== 'words') {
      this.set(option, value)
      this.close()
      return
    }
    const named = blanks.namedIn(commands.valueOf(this.chosen.value, option))
    this.set(
      option,
      (named.includes(value) ? named.filter(word => word !== value) : [...named, value]).join(' ')
    )
    this.point(option, value)
  }

  /**
   * Previews in the line the value a reader points at, which for a list adds
   * the word to the ones already named, or the subcommand an errand runs.
   */
  point(option: commands.Option | null, value: string | null): void {
    if (value === null || !option) {
      this.peeked.value = value === null ? null : { name: ERRANDS, value }
      return
    }
    const named = blanks.namedIn(commands.valueOf(this.chosen.value, option))
    this.peeked.value = {
      name  : option.name,
      value : blanks.kindOf(option) === 'words' && !named.includes(value)
        ? [...named, value].join(' ')
        : value
    }
  }

  /**
   * Returns the reader to the control named `name` once the page has drawn it.
   */
  async refocus(name: string): Promise<void> {
    await nextTick()
    this.root.value?.querySelector<HTMLElement>(`[data-option="${CSS.escape(name)}"]`)?.focus()
  }

  /**
   * Sets `option` to `value`, which ends any preview, so the line shows what
   * the reader has just set.
   */
  set(option: commands.Option, value: commands.Setting): void {
    this.peeked.value = null
    this.chosen.value = { ...this.chosen.value, [option.name]: value }
  }

  /**
   * Picks `subcommand`, which starts where its task runs it and closes any
   * folder.
   */
  switched(subcommand: commands.Subcommand): void {
    this.current.value = subcommand
    this.chosen.value  = commands.started(subcommand)
    this.close(false)
  }

  /**
   * Draws the ribbon from the open blank to its words in the line, or clears it
   * while no folder is open.
   */
  #draw(): void {
    const box   = this.root.value
    const name  = this.opened.value
    const blank = name ? box?.querySelector<HTMLElement>(`[data-option="${CSS.escape(name)}"]`) : null
    const block = box?.querySelector<HTMLElement>('.language-bash')
    if (!box || !blank || !block || !this.folded.value) {
      this.ribbon.value = ''
      return
    }
    const words = [
      ...box.querySelectorAll<HTMLElement>(`pre [data-option="${CSS.escape(name!)}"]`)
    ]
    this.ribbon.value = ribbonOf(
      box.getBoundingClientRect(),
      blank.getBoundingClientRect(),
      block.getBoundingClientRect(),
      words.map(word => word.getBoundingClientRect())
    )
  }
}
