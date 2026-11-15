import { DURATIONS, clamp } from '@tidemark/kit/drawing'

import session from '../../rendered/session.json' with { type: 'json' }

import { rowsOf } from '../common/columns.ts'

/**
 * Every moment of the replay, laid out once, meaning the lines each window
 * holds in the order it prints them, and each beat with the wait before it
 * and the moment it leaves the windows at.
 */
export interface Laid {
  beats   : readonly Beat[]
  windows : readonly [readonly Shown[], readonly Shown[]]
}

/**
 * One beat of the replay, the wait in milliseconds before it and the moment
 * it leaves the windows at.
 */
interface Beat {
  moment : Moment
  wait   : number
}

/**
 * Where the replay stands after a beat, meaning the window the session types
 * in, whether the new window has opened, how many lines each window shows,
 * the command typed at the prompt and how many of its letters, whether that
 * command is running, and how many commands have finished.
 */
export interface Moment {
  active  : 0 | 1
  done    : number
  open    : boolean
  running : boolean
  shown   : readonly [number, number]
  typed   : number
  typing  : number
}

/**
 * How the replay paces itself, in milliseconds, meaning the wait before a
 * command starts typing, the wait after its last letter before it runs, the
 * wait before a step's first line, as long as the step took between `least`
 * and `most`, the wait between two lines of output after that, the wait
 * before the note standing in for the installer's output, and the wait
 * before the new window opens.
 */
export interface Pace {
  each   : number
  enters : number
  least  : number
  most   : number
  note   : number
  opens  : number
  start  : number
}

/**
 * One command of the session, as the page writes it, with each line it prints
 * and how long it took, where the session names the time.
 */
export type Command = (typeof STEPS)[number]

/**
 * One line a window holds: a command at its prompt, beside the folder the
 * shell stands in, the step it is, and the time it took, a line of output as
 * its runs, the note the installer leaves in place of its own output, or the
 * line a window opens on.
 */
export type Shown =
  | { dir: string, kind: 'command', step: number, text: string, time: string | null }
  | { kind: 'login' | 'note', text: string }
  | { kind: 'out', runs: readonly Run[] }

/**
 * A stretch of one printed line in one style, its styles named as the
 * terminal's sheet names them.
 */
export type Run = Command['printed'][number][number]

/**
 * The folder the shell stands in once `cd` enters the clone.
 */
export const CLONE = 'tidemark'
/**
 * How the replay paces itself, each step waiting before its first line as
 * long as it took on the Mac it was captured on, held to at least 0.12 s and
 * cut to 3.2 s, so the run that builds the environment does not hold the
 * screen still for half a minute.
 */
export const PACE: Pace = {
  each   : 40,
  enters : 260,
  least  : 120,
  most   : 3200,
  note   : 520,
  opens  : 900,
  start  : 380
}
/**
 * The commands of the session's block, each with what it prints and how long
 * it took.
 */
const STEPS = rowsOf(session.steps)
/**
 * The commands the replay types, the installer a Mac takes ahead of the block
 * that clones the repository, each with what it prints.
 */
export const COMMANDS: readonly Command[] = [
  { command: session.installer, printed: [], seconds: null },
  ...STEPS
]

/**
 * The folder the shell stands in once the first `done` commands have run.
 */
export const dirAfter = (done: number): string =>
  COMMANDS.slice(0, done).some(one => one.command === `cd ${CLONE}`) ? CLONE : '~'

/**
 * Lays out the replay from the command at `from`, in the first window until
 * the installer has run and in the new window after it, where a command types
 * itself a letter every `DURATIONS.type`, runs, and prints each line it
 * printed, the first after as long as it took, a long wait cut short. The
 * installer prints the note `note` in place of its own output.
 *
 * Args:
 *   from : The command the replay starts on, where one past the installer
 *     starts in the new window alone.
 *   note : What stands in for the installer's own output.
 *   pace : How the replay paces itself.
 */
export function laid(from: number, note: string, pace: Pace = PACE): Laid {
  const windows: [Shown[], Shown[]] = [[], []]
  const beats: Beat[]               = []
  let moment: Moment                = {
    active  : from === 0 ? 0 : 1,
    done    : from,
    open    : from > 0,
    running : false,
    shown   : [0, 0],
    typed   : 0,
    typing  : from
  }
  const beat = (wait: number, change: Partial<Moment>): void => {
    moment = { ...moment, ...change }
    beats.push({ moment, wait })
  }
  const print = (line: Shown, wait: number, change: Partial<Moment> = {}): void => {
    const into = windows[moment.active]
    into.push(line)
    const [first, second] = moment.shown
    beat(wait, { ...change, shown: moment.active === 0 ? [into.length, second] : [first, into.length] })
  }

  COMMANDS.forEach((one, step) => {
    if (step < from) return
    const time = one.seconds === null ? null : timed(one.seconds)
    beat(pace.start, { typed: 0, typing: step })
    for (let typed = 1; typed <= one.command.length; typed += 1) beat(DURATIONS.type, { typed })
    const command: Shown = { dir: dirAfter(step), kind: 'command', step, text: one.command, time }
    print(command, pace.enters, { running: true, typed: 0 })
    const first = clamp((one.seconds ?? 0) * 1000, pace.least, pace.most)
    one.printed.forEach((runs, at) => { print({ kind: 'out', runs }, at === 0 ? first : pace.each) })
    if (step === 0) print({ kind: 'note', text: note }, pace.note)
    beat(pace.least, { done: step + 1, running: false })
    if (step === 0) beat(pace.opens, { active: 1, open: true })
  })
  return { beats, windows }
}

/**
 * Names a step's time as a terminal's prompt gives it, in milliseconds under a
 * second and in seconds to a tenth from there.
 */
export const timed = (seconds: number): string =>
  seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(1)} s`
