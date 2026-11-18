import { formatDate, useElementVisibility, useEventListener } from '@vueuse/core'
import { tv }                                                  from 'tailwind-variants/lite'
import { type DefaultTheme, useData }                          from 'vitepress'
import { type Ref, type VNode, type WatchSource, defineComponent, nextTick, onMounted, ref, watch } from 'vue'

import { PLAYBACK, usePlayed }   from '../../../lib/shared/reproduce/playback.ts'
import { Session }               from '../../../lib/shared/reproduce/session.ts'
import type { Replayable }       from '../../../lib/shared/sandbox/schemas.ts'
import { lights }                from '../../shared/lights.tsx'
import { strokes }               from '../../shared/strokes.tsx'

/**
 * The parts of the install's terminal, a Mac's terminal window, its title bar
 * with the three window buttons, its title centered, and the control that plays
 * the install again, over its screen, which scrolls back through everything
 * printed in it and sideways along a row wider than the window, each row
 * standing whole so the setup script's strip keeps its shape, and the
 * terminal's steady block cursor ending the row it stands on. On a page the
 * screen holds 80 columns and the desk stands about twenty rows tall, and on
 * First Soundings it holds 64 and fills the window it stands in. In a window
 * 600 px wide or wider on a page, or 460 px on First Soundings, the type
 * shrinks with the window from 14 px, to about 11.7 and 11 px at those widths,
 * so the columns fit beside the widest scrollbar and no row scrolls sideways,
 * whereas in a narrower window it stands at 14 px and the rows scroll. The
 * control that plays the install again stands quiet at the bar's right end, an
 * arrow turning back on itself, and darkens under a pointer.
 */
const PARTS = tv({
  slots: {
    bar    : 'grid h-30 flex-none grid-cols-bar items-center border-b border-rule bg-raised px-10',
    base   : 'relative',
    cursor : 'ml-1 inline-block h-em-1.2 w-em-0.6 bg-ink opacity-75',
    light  : 'size-12 rounded-pill',
    lights : 'flex gap-7',
    row    : 'relative min-h-em-1.5 w-max whitespace-pre',
    title  : 'truncate text-center font-text text-14/1.4 font-500 text-quiet',
    window : '@container absolute inset-0 flex flex-col overflow-hidden rounded-10 bg-vp-code shadow-pane',

    again: [
      'grid h-22 w-24 cursor-pointer place-items-center justify-self-end rounded-5 text-quiet hover:wash-ink/8 hover:text-ink',
      'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-link',
      '*:size-15 *:fill-none *:stroke-current *:stroke-1.6'
    ],

    screen: [
      'min-h-0 flex-1 scrollbar-thin overflow-auto overscroll-contain px-10 pt-8 pb-10 font-numerals text-14/1.5 text-ink',
      'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link'
    ]
  },

  variants: {
    windowed: {
      false : { base: 'my-24 h-480', screen: '@min-600:text-fit-terminal/1.5' },
      true  : { base: 'm-12 h-auto flex-1', screen: '@min-460:text-fit-windowed/1.5' }
    }
  }
})
/**
 * The columns the screen holds on a page and on First Soundings.
 */
const COLUMNS = { false: 80, true: 64 } as const
/**
 * How long before the session starts the shell last logged in, in minutes,
 * and the terminal it was made on.
 */
const LOGIN = { ago: 3, on: 'ttys000' } as const
/**
 * How far the cursor sits below the baseline, as a terminal's block stands
 * on the line beneath the letters.
 */
const SUNK  = { verticalAlign: 'calc(-1 * var(--tm-em-0\\.22))' }


/**
 * The line the window opens on, naming when the shell last logged in, as a
 * Mac writes the time: the weekday, the month, the day padded to two places,
 * and the time of day.
 */
function loginOf(now: number): string {
  const when = new Date(now - LOGIN.ago * 60_000)
  const at   = formatDate(when, `ddd MMM [${String(when.getDate()).padStart(2)}] HH:mm:ss`, { locales: 'en-US' })
  return `Last login: ${at} on ${LOGIN.on}`
}


/**
 * Keeps the screen at its foot as rows arrive and as it comes on the
 * screen, which `arrived` reads, unless a reader has scrolled back from it.
 */
function useFollowing(screen: Readonly<Ref<HTMLElement | undefined>>, arrived: WatchSource[]): void {
  let pinned = true
  useEventListener(screen, 'scroll', () => {
    const one = screen.value!
    pinned    = one.scrollHeight - one.scrollTop - one.clientHeight < 24
  }, { passive: true })
  watch(arrived, () => {
    void nextTick(() => { if (pinned && screen.value) screen.value.scrollTop = screen.value.scrollHeight })
  })
}


/**
 * The control at the right of the title bar that plays the install again from
 * its first command, drawn as an arrow turning back on itself.
 */
const againOf = (again: () => void): VNode => (
  <button
    aria-label='Play the install again'
    class={PARTS().again()}
    onClick={again}
    title='Plays the install again from the start'
    type='button'
  >
    <svg aria-hidden='true' viewBox='0 0 16 16'>
      <path d='M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3' stroke-linecap='round' stroke-linejoin='round' />
    </svg>
  </button>
)

/**
 * A Mac's terminal playing the setup script's session, run with `--replay`
 * on the newest release a replay rebuilds, in the reader's scheme. It plays
 * once, the first time it is on the screen and `shown`, each chunk the
 * script prints landing as long after the command as it did, and holds
 * where it stands while it is off the screen. It then rests on the settled
 * screen, which scrolls back through everything printed in it, until the
 * control in its title bar plays it again, which says it has been `used`.
 * While the site's drawings hold, it shows the settled screen at once.
 */
export const InstallTerminal = defineComponent({
  name  : 'InstallTerminal',
  props : {
    shown    : { default: true, type: Boolean },
    windowed : Boolean
  },
  emits : { used: () => true },

  setup(props, { emit }) {
    const { isDark, theme }           = useData<DefaultTheme.Config & { replayable: readonly Replayable[] }>()
    const { tag }                     = theme.value.replayable[0]!
    const login                       = ref('')
    const root                        = ref<HTMLElement>()
    const element                     = ref<HTMLElement>()
    const visible                     = useElementVisibility(root)
    const going                       = (): boolean => props.shown && visible.value
    const cols                        = COLUMNS[`${props.windowed}`]
    const { again, playing, screen }  = usePlayed(
      still => new Session(isDark.value ? 'dark' : 'light', tag, cols).tape(still),
      going,
      { ...PLAYBACK, cols }
    )
    const playedAgain                 = (): void => {
      again()
      emit('used')
    }
    useFollowing(element, [screen, going])
    onMounted(() => { login.value = loginOf(Date.now()) })

    return (): VNode => {
      const parts = PARTS({ windowed: props.windowed })
      const shown = screen.value
      return (
        <div class={parts.base()} ref={root}>
          <div class={parts.window()}>
            <div class={parts.bar()}>
              <span aria-hidden='true' class={parts.lights()}>{lights(parts.light())}</span>
              <span class={parts.title()}>{`you — ${playing.value ? 'sh' : '-zsh'} — ${cols}×24`}</span>
              {againOf(playedAgain)}
            </div>
            <div aria-label='Terminal, showing a fresh install' class={parts.screen()} ref={element} tabindex={0}>
              <div class={parts.row()}>{login.value}</div>
              {shown.rows.map((cells, at) => (
                <div class={parts.row()}>
                  {strokes(cells)}
                  {shown.cursor && at === shown.row ? <span aria-hidden='true' class={parts.cursor()} style={SUNK} /> : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      )
    }
  }
})
