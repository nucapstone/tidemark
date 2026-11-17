import { useElementSize, useScroll } from '@vueuse/core'
import { tv }                        from 'tailwind-variants/lite'
import { useData }                   from 'vitepress'
import { type VNode, defineComponent, nextTick, ref, watch } from 'vue'

import { usePlayed }             from '../../../lib/shared/reproduce/playback.ts'
import { COLS }                  from '../../../lib/shared/reproduce/script.ts'
import { Session }               from '../../../lib/shared/reproduce/session.ts'
import { type Brush, strokesOf } from '../../../lib/shared/reproduce/tty.ts'
import { lights }                from '../../shared/lights.tsx'

/**
 * The classes each of the 16 ANSI colors gh prints in takes, its bright form
 * drawn as its normal one, and the terminal's own ink for the rest.
 */
const ANSI: Readonly<Record<number, string>> = {
  2  : 'text-celadon-text',
  3  : 'text-apricot-text',
  6  : 'text-link',
  10 : 'text-celadon-text'
}
/**
 * The pieces of the session's terminal: a Mac's window, its title bar with
 * the three window buttons and its title, over its screen, 80 columns fitted
 * to the window's width, which keeps to the newest row as the session prints
 * and scrolls back under the wheel, and the cursor where it shows.
 */
const PARTS = tv({
  slots: {
    bar    : 'grid grid-cols-bar items-center border-b border-rule bg-elevated px-10 py-5',
    cursor : 'bg-ink',
    grid   : 'block font-numerals leading-1.4 whitespace-pre text-ink',
    light  : 'size-10 rounded-pill',
    lights : 'flex gap-6',
    row    : 'block min-h-lh',
    screen : 'relative z-1 min-h-0 flex-1 scrollbar-thin overflow-auto overscroll-contain px-10 py-8',
    title  : 'truncate text-center font-text text-12 font-500 text-quiet',
    window : '@container flex terminal-window flex-col overflow-hidden rounded-10 border border-rule'
  }
})
/**
 * The ems a row of the terminal's columns spans, each column 0.6 em wide in
 * the mono face, with 0.4 em to spare.
 */
const ems = COLS * 0.6 + 0.4

/**
 * The classes and the style a cell's look `look` draws its run in.
 */
function drawn(look: Brush): { class: (false | string | undefined)[], style: Record<string, string> } {
  const style: Record<string, string> = {}
  if (typeof look.fg === 'string') style.color = look.fg
  if (typeof look.bg === 'string') style.backgroundColor = look.bg
  const ansi = typeof look.fg === 'number' ? ANSI[look.fg] : undefined
  return {
    class : [ansi, look.dim && !look.fg && 'text-quiet', look.bold && 'font-700', look.line && 'underline'],
    style : style
  }
}

/**
 * The setup script's session as a terminal plays it, run with `--replay tag`
 * on a Mac in the reader's scheme, its screen keeping to the newest row while
 * the reader has not scrolled back from it.
 */
export const StartSession = defineComponent({
  name: 'ReproduceStartSession',

  props: { tag: { required: true, type: String } },

  setup(props) {
    const { isDark }       = useData()
    const element          = ref<HTMLElement>()
    const { arrivedState } = useScroll(element)
    const { width }        = useElementSize(element)
    const screen           = usePlayed(
      still => new Session(isDark.value ? 'dark' : 'light', props.tag).tape(still)
    )
    watch(screen, () => {
      if (arrivedState.bottom) {
        void nextTick(() => { element.value?.scrollTo({ top: element.value.scrollHeight }) })
      }
    })
    return (): VNode => {
      const parts = PARTS()
      const shown = screen.value
      return (
        <span aria-hidden='true' class={parts.window()}>
          <span class={parts.bar()}>
            <span class={parts.lights()}>{lights(parts.light())}</span>
            <span class={parts.title()}>~ — sh</span>
          </span>
          <span class={parts.screen()} ref={element}>
            <span class={parts.grid()} style={{ fontSize: `${width.value / ems}px` }}>
              {shown.rows.map((cells, at) => (
                <span class={parts.row()}>
                  {strokesOf(cells).map(run => <span {...drawn(run.look)}>{run.text}</span>)}
                  {shown.cursor && at === shown.row ? <span class={parts.cursor()}> </span> : null}
                </span>
              ))}
            </span>
          </span>
        </span>
      )
    }
  }
})
