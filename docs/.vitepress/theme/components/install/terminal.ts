import {
  formatDate,
  useClipboard,
  useElementVisibility,
  useEventListener,
  useMediaQuery,
  usePreferredReducedMotion,
  useTimeoutFn
} from '@vueuse/core'
import {
  type PropType,
  type Ref,
  type VNode,
  computed,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref,
  watch
} from 'vue'

import * as replay from '../../../lib/shared/install/replay.ts'

/**
 * What a window draws from, meaning every line each window holds, the login
 * line each opens on, what runs the waiting command, each window's screen,
 * and whether the reader's device only touches.
 */
interface Windowed {
  lines   : replay.Laid['windows']
  logins  : readonly string[]
  run     : () => void
  screens : readonly [Ref<HTMLElement | undefined>, Ref<HTMLElement | undefined>]
  touch   : boolean
}

/**
 * The edge a box of the help opens a line on, whose lines stand whole and
 * scroll sideways rather than wrap.
 */
const BOXED  = /^[╭│╰]/u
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
 * One line of output as its runs, each in the classes its styles name.
 */
const outOf = (runs: readonly replay.Run[]): VNode[] => runs.map(run =>
  h('span', { class: run.styles.map(style => `tm-install-${style}`) }, run.text))

/**
 * The program a terminal names in its title while `command` runs, which a
 * shell's own `cd` leaves as the shell.
 */
const programOf = (command: string): string | null =>
  command.startsWith('cd ') ? null : command.split(' ')[0]!

/**
 * The prompt a Mac's default zsh writes, its user, its host, and the folder
 * it stands in.
 */
const promptOf = (dir: string): string => `you@Mac ${dir} % `

/**
 * Every line a window has printed, each command at its prompt beside the one
 * time it took, once it has finished, and Copy in its right margin, which says
 * it has copied for a moment after a press.
 */
const Printed = defineComponent({
  name  : 'Printed',
  props : {
    count : { required: true, type: Number },
    done  : { required: true, type: Number },
    lines : { required: true, type: Array as PropType<readonly replay.Shown[]> }
  },

  setup(props) {
    const clipboard = useClipboard({ copiedDuring: 1400, legacy: true })
    const copy      = (text: string): VNode => h('button', {
      'aria-label' : `Copy ${text}`,
      'class'      : 'tm-button tm-button-compact tm-install-copy',
      'onClick'    : () => { void clipboard.copy(text) },
      'type'       : 'button'
    }, clipboard.copied.value && clipboard.text.value === text ? 'Copied' : 'Copy')
    const lineOf = (line: replay.Shown): VNode => {
      if (line.kind === 'out') {
        const boxed = BOXED.test(line.runs[0]?.text ?? '')
        return h('div', { class: ['tm-install-line', { 'tm-install-boxed': boxed }] },
          line.runs.length > 0 ? outOf(line.runs) : ' ')
      }
      if (line.kind !== 'command') {
        return h('div', { class: ['tm-install-line', `tm-install-${line.kind}`] }, line.text)
      }
      return h('div', { class: 'tm-install-line tm-install-command' }, [
        h('span', { class: 'tm-install-prompt' }, promptOf(line.dir)),
        line.text,
        h('span', { class: 'tm-install-margin' }, [
          line.time && props.done > line.step ? h('span', { class: 'tm-install-time' }, line.time) : null,
          copy(line.text)
        ])
      ])
    }
    return (): VNode[] => props.lines.slice(0, props.count).map(lineOf)
  }
})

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
 * Plays the replay `laid` sets out from its first beat on the browser's clock
 * while `playing` holds, stopping at each command waiting at the prompt until
 * `run` runs it, which calls `used`. A reader who prefers reduced motion meets
 * the replay at the next command waiting at once.
 */
function useReplay(laid: replay.Laid, playing: () => boolean, used: () => void) {
  const { beats } = laid
  const count     = ref(0)
  const reduced   = usePreferredReducedMotion()
  const moment    = computed(() => beats[Math.max(0, count.value - 1)]!.moment)
  const ended     = computed(() => count.value >= beats.length)
  const stepping  = useTimeoutFn(() => {
    count.value += 1
    play()
  }, () => beats[count.value]?.wait ?? 0, { immediate: false })
  const play = (): void => {
    if (!playing()) return
    if (reduced.value !== 'reduce') {
      if (!moment.value.waiting && !ended.value) stepping.start()
      return
    }
    while (!moment.value.waiting && !ended.value) count.value += 1
  }
  watch(playing, now => { if (now) play(); else stepping.stop() })
  onMounted(play)
  return {
    moment,
    run: (): void => {
      if (!moment.value.waiting) return
      count.value += 1
      used()
      play()
    }
  }
}

/**
 * The line at the prompt of the window a reader types in, the command typed
 * so far beside the cursor, and the hint to run it where it waits, or the
 * cursor alone while a command runs.
 */
function promptLine(moment: replay.Moment, dir: string, run: () => void, touch: boolean): VNode {
  const { running, typed, typing, waiting } = moment
  const cursor = h('span', { 'aria-hidden': 'true', 'class': 'tm-install-cursor' })
  if (running) return h('div', { class: 'tm-install-line' }, [cursor])
  return h('div', { class: ['tm-install-line', { 'tm-install-waiting': waiting }], onClick: run }, [
    h('span', { class: 'tm-install-prompt' }, promptOf(dir)),
    replay.COMMANDS[typing]!.command.slice(0, typed),
    cursor,
    waiting
      ? h('span', { class: 'tm-caps tm-install-hint' }, touch ? 'Tap to run' : '⏎ Return to run')
      : null
  ])
}

/**
 * One window as the replay leaves it at `moment`, its title naming its folder
 * and what runs in it, over its screen, which takes Return where a command
 * waits in it.
 */
function windowOf(windowed: Windowed, index: 0 | 1, moment: replay.Moment): VNode {
  const { active, done, running, shown, typing, waiting } = moment
  const on      = active === index
  const lines   = windowed.lines[index]
  const dir     = on ? replay.dirAfter(done) : lines.findLast(line => line.kind === 'command')?.dir ?? '~'
  const command = replay.COMMANDS[typing]!.command
  const program = on && running ? programOf(command) : null
  return h('div', { class: ['tm-install-window', { 'tm-install-back': !on }] }, [
    h('div', { class: 'tm-install-bar' }, [
      h('span', { 'aria-hidden': 'true', 'class': 'tm-install-lights' }, [h('i'), h('i'), h('i')]),
      h('span', { class: 'tm-install-title' },
        `${dir === '~' ? 'you' : dir} — ${program ?? '-zsh'} — 80×24`)
    ]),
    h('div', {
      'aria-label' : on && waiting
        ? `Terminal, with ${command} waiting at the prompt for Return`
        : 'Terminal',
      'class'      : 'tm-install-screen',
      'onKeydown'  : (event: KeyboardEvent) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        windowed.run()
      },
      'ref'        : windowed.screens[index],
      'tabindex'   : on ? 0 : -1
    }, [
      h('div', { class: 'tm-install-line tm-install-login' }, windowed.logins[index]),
      h(Printed, { count: shown[index], done, lines }),
      on ? promptLine(moment, dir, windowed.run, windowed.touch) : null
    ])
  ])
}

/**
 * A Mac's terminal replaying the fresh install From a Fresh Clone sets out,
 * from the installer, or `from` a later command alone in its window. Each
 * command types itself at the prompt and waits there, where Return in the
 * terminal, or a press on the prompt, runs it, and its real output prints at a
 * pace drawn from how long it took. Once the installer has run, a new window
 * opens over the first on its own login line, as a new terminal does. A
 * command line offers Copy under a pointer or the focus, and the screen
 * scrolls back through everything printed in it. The replay plays only while
 * the terminal is on the screen and `shown`, a reader who prefers reduced
 * motion meets each command typed whole, and the terminal says it has been
 * `used` each time a reader runs a command.
 */
export const InstallTerminal = defineComponent({
  name  : 'InstallTerminal',
  props : {
    from  : { default: 1, type: Number },
    shown : { default: true, type: Boolean }
  },
  emits : { used: () => true },

  setup(props, { emit }) {
    const laid            = replay.laid(props.from, NOTE)
    const logins          = ref<readonly string[]>(['', ''])
    const root            = ref<HTMLElement>()
    const screens         = [ref<HTMLElement>(), ref<HTMLElement>()] as const
    const touch           = useMediaQuery('(hover: none)')
    const visible         = useElementVisibility(root)
    const { moment, run } = useReplay(laid, () => props.shown && visible.value, () => { emit('used') })
    useFollowing(screens, () => moment.value.shown)
    onMounted(() => {
      const now    = Date.now()
      logins.value = LOGINS.map(({ ago, on }) =>
        `Last login: ${loginAt(new Date(now - ago * 60_000))} on ${on}`)
    })

    return (): VNode => {
      const windowed = { lines: laid.windows, logins: logins.value, run, screens, touch: touch.value }
      const two      = props.from === 0 && moment.value.open
      return h('div', { class: ['tm-install', { 'tm-install-two': two }], ref: root }, [
        props.from === 0 ? windowOf(windowed, 0, moment.value) : null,
        moment.value.open ? windowOf(windowed, 1, moment.value) : null
      ])
    }
  }
})
