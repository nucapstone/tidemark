import {
  formatDate,
  useElementVisibility,
  useEventListener,
  usePreferredReducedMotion,
  useTimeoutFn
} from '@vueuse/core'
import { tv }                                                                                    from 'tailwind-variants/lite'
import { type Ref, type VNode, computed, defineComponent, nextTick, onMounted, ref, watch } from 'vue'

import * as replay                        from '../../../lib/shared/install/replay.ts'
import { lights }                         from '../../shared/lights.tsx'
import { Printed, loginLine, promptLine } from './printed.tsx'

/**
 * What a window draws from, meaning what plays the install again, every line
 * each window holds, the login line each opens on, and each window's screen.
 */
interface Windowed {
  again   : () => void
  lines   : replay.Laid['windows']
  logins  : readonly string[]
  screens : readonly [Ref<HTMLElement | undefined>, Ref<HTMLElement | undefined>]
}

/**
 * The parts of the install's terminal, a Mac's terminal window, its title bar
 * with the three window buttons, its title centered, and the control that
 * plays the install again, over its screen, which scrolls back through
 * everything printed in it. The window a new terminal opens stands over the
 * first, offset as a new window opens, the first then dimmed behind it with
 * its buttons gray. On a page the desk stands about twenty rows tall, and on
 * First Soundings it fills the window it stands in. The control that plays
 * the install again stands quiet at the bar's right end, an arrow turning
 * back on itself, and darkens under a pointer.
 */
const PARTS = tv({
  slots: {
    bar    : 'grid h-30 flex-none grid-cols-bar items-center border-b border-rule bg-raised px-10',
    base   : 'relative',
    light  : 'size-12 rounded-pill',
    lights : 'flex gap-7',
    title  : 'truncate text-center font-text text-14/1.4 font-500 text-quiet',
    window : 'absolute flex flex-col overflow-hidden rounded-10 bg-vp-code shadow-window',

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
    back  : { true: { screen: 'opacity-55' } },
    place : {
      ahead  : { window: 'top-30 right-0 bottom-0 left-22 motion-safe:animate-window-opens' },
      alone  : { window: 'inset-0' },
      behind : { window: 'top-0 right-22 bottom-30 left-0' }
    },
    windowed : { false: { base: 'my-24 h-480' }, true: { base: 'm-12 h-auto flex-1' } }
  }
})
/**
 * A window as a Mac's terminal opens it, on the line naming the last login and
 * the terminal it was made on, `ago` minutes before the replay starts.
 */
const LOGINS = [{ ago: 100, on: 'console' }, { ago: 3, on: 'ttys000' }] as const
/**
 * The words standing in a terminal for the installer's own output, which
 * writes its activation line to zsh's startup file, the shell a Mac opens.
 */
const NOTE   = 'mise’s installer installs mise and adds its activation line to ~/.zshrc. Activation '
             + 'reaches only a shell started after that, so a new terminal opens next.'


/**
 * The time a login line names, as a Mac writes it, the weekday, the month,
 * the day padded to two places, and the time of day.
 */
const loginAt = (when: Date): string =>
  formatDate(when, `ddd MMM [${String(when.getDate()).padStart(2)}] HH:mm:ss`, { locales: 'en-US' })

/**
 * The program a terminal names in its title while `command` runs, which a
 * shell's own `cd` leaves as the shell.
 */
const programOf = (command: string): string | null =>
  command.startsWith('cd ') ? null : command.split(' ')[0]!


/**
 * Keeps each window's screen at its foot as lines arrive, unless a reader has
 * scrolled back from it.
 */
function useFollowing(screens: readonly Ref<HTMLElement | undefined>[], arrived: () => unknown): void {
  const pinned = screens.map(() => true)
  for (const [index, screen] of screens.entries()) {
    useEventListener(screen, 'scroll', () => {
      const one     = screen.value!
      pinned[index] = one.scrollHeight - one.scrollTop - one.clientHeight < 24
    }, { passive: true })
  }
  watch(arrived, () => {
    void nextTick(() => {
      for (const [index, screen] of screens.entries()) {
        if (pinned[index] && screen.value) screen.value.scrollTop = screen.value.scrollHeight
      }
    })
  })
}

/**
 * Plays the replay `laid` sets out on the browser's clock while `playing`
 * holds, from its first beat to its last, where it rests until `again` plays
 * it from the first beat once more. A reader who prefers reduced motion meets
 * the screen as the replay leaves it at once.
 */
function useReplay(laid: replay.Laid, playing: () => boolean) {
  const { beats } = laid
  const count     = ref(0)
  const reduced   = usePreferredReducedMotion()
  const moment    = computed(() => beats[Math.max(0, count.value - 1)]!.moment)
  const stepping  = useTimeoutFn(() => {
    count.value += 1
    play()
  }, () => beats[count.value]?.wait ?? 0, { immediate: false })
  const play = (): void => {
    if (!playing() || count.value >= beats.length) return
    if (reduced.value === 'reduce') count.value = beats.length
    else stepping.start()
  }
  watch(playing, now => { if (now) play(); else stepping.stop() })
  onMounted(play)
  return {
    again: (): void => {
      stepping.stop()
      count.value = 0
      play()
    },
    moment
  }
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
 * One window as the replay leaves it at `moment`, its title naming its folder
 * and what runs in it beside the control that plays the install again, in
 * the window in use, over its screen.
 */
function windowOf(windowed: Windowed, index: 0 | 1, moment: replay.Moment, place: 'ahead' | 'alone' | 'behind'): VNode {
  const { active, done, running, shown, typing } = moment
  const on      = active === index
  const lines   = windowed.lines[index]
  const dir     = on ? replay.dirAfter(done) : lines.findLast(line => line.kind === 'command')?.dir ?? '~'
  const program = on && running ? programOf(replay.COMMANDS[typing]!.command) : null
  return (
    <div class={PARTS({ place }).window()}>
      <div class={PARTS().bar()}>
        <span aria-hidden='true' class={PARTS().lights()}>
          {lights(PARTS().light(), on)}
        </span>
        <span class={PARTS().title()}>{`${dir === '~' ? 'you' : dir} — ${program ?? '-zsh'} — 80×24`}</span>
        {on ? againOf(windowed.again) : null}
      </div>
      <div
        aria-label='Terminal, showing a fresh install'
        class={PARTS({ back: !on }).screen()}
        ref={windowed.screens[index]}
        tabindex={on ? 0 : -1}
      >
        {loginLine(windowed.logins[index]!)}
        <Printed count={shown[index]} done={done} lines={lines} />
        {on ? promptLine(moment, dir) : null}
      </div>
    </div>
  )
}

/**
 * A Mac's terminal playing the fresh install From a Fresh Clone sets out,
 * from the installer, or `from` a later command alone in its window. It plays
 * once, the first time it is on the screen and `shown`, each command typing
 * itself at the prompt and running, and its real output printing after as
 * long as it took, a long wait cut short. Once the installer has run, a new
 * window opens over the first on its own login line, as a new terminal does.
 * It then rests on the settled screen, which scrolls back through everything
 * printed in it, until the control in its title bar plays it again, which
 * says it has been `used`. A command line offers Copy under a pointer or the
 * focus, and a reader who prefers reduced motion meets the settled screen.
 */
export const InstallTerminal = defineComponent({
  name  : 'InstallTerminal',
  props : {
    from     : { default: 1, type: Number },
    shown    : { default: true, type: Boolean },
    windowed : Boolean
  },
  emits : { used: () => true },

  setup(props, { emit }) {
    const laid              = replay.laid(props.from, NOTE)
    const logins            = ref<readonly string[]>(['', ''])
    const root              = ref<HTMLElement>()
    const screens           = [ref<HTMLElement>(), ref<HTMLElement>()] as const
    const visible           = useElementVisibility(root)
    const { again, moment } = useReplay(laid, () => props.shown && visible.value)
    const playedAgain       = (): void => {
      again()
      emit('used')
    }
    useFollowing(screens, () => moment.value.shown)
    onMounted(() => {
      const now    = Date.now()
      logins.value = LOGINS.map(({ ago, on }) =>
        `Last login: ${loginAt(new Date(now - ago * 60_000))} on ${on}`)
    })

    return (): VNode => {
      const windowed = { again: playedAgain, lines: laid.windows, logins: logins.value, screens }
      const two      = props.from === 0 && moment.value.open
      return (
        <div class={PARTS({ windowed: props.windowed }).base()} ref={root}>
          {props.from === 0 ? windowOf(windowed, 0, moment.value, two ? 'behind' : 'alone') : null}
          {moment.value.open ? windowOf(windowed, 1, moment.value, two ? 'ahead' : 'alone') : null}
        </div>
      )
    }
  }
})
