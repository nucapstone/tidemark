import reference from '../../rendered/commands.json' with { type: 'json' }

/**
 * What a reader has set on a subcommand, each option's name beside its value,
 * where a flag holds whether it is on and an argument read by position holds
 * every word typed for it.
 */
export type Chosen = Readonly<Record<string, Setting>>

/**
 * One option a subcommand takes, as the render task writes it from the help
 * cyclopts renders, where `readings` holds what each of its `choices` means
 * wherever the type it reads states that.
 */
export interface Option {
  accepts    : string
  choices    : readonly string[]
  default    : string | null
  flag       : boolean
  help       : string
  left       : string
  name       : string
  positional : boolean
  readings   : Readonly<Partial<Record<string, string>>>
  required   : boolean
}

/**
 * What one option holds, whether a flag is on or the words typed for it.
 */
export type Setting = boolean | string

/**
 * One subcommand a reader can run, as the render task writes it.
 */
export interface Subcommand {
  name    : string
  options : readonly Option[]
  summary : string
  task    : Task | null
  usage   : string
}

/**
 * The `mise` task that runs a subcommand, where `forwards` says whether it hands
 * on what a reader types after the task's name.
 */
interface Task {
  forwards : boolean
  name     : string
}

/**
 * How the task running a subcommand stands beside what a reader has set,
 * which is running exactly that line, leaving out `options` it cannot hand on,
 * or nothing where no task runs the subcommand.
 */
export type TaskState =
  | { kind: 'sealed', options: readonly Option[], task: string }
  | { kind: 'none' }
  | { kind: 'same', line: string }

export const RUNNER = reference.runner
// No cast, so a field the render task stops writing fails to compile here.
export const SUBCOMMANDS: readonly Subcommand[] = reference.subcommands

/**
 * Sorts a subcommand's options into the order its line sets them out, the
 * options read by name first in the order the subcommand declares them and the
 * words read by position last, as the line `--help` opens on does.
 */
export const ordered = (options: readonly Option[]): Option[] =>
  options.toSorted((one, two) => Number(one.positional) - Number(two.positional))

/**
 * What an option comes to when a reader leaves it out, which is where its
 * control starts.
 */
const resting = (option: Option): Setting => option.flag ? false : option.default ?? ''

/**
 * What a reader has set an option to, or where it rests where they have set
 * nothing.
 */
export const valueOf = (chosen: Chosen, option: Option): Setting => chosen[option.name] ?? resting(option)

/**
 * The words one option adds to the command line, which are none while it rests
 * where the subcommand would leave it.
 */
export function wordsOf(option: Option, value: Setting): string[] {
  if (typeof value === 'boolean') return value ? [option.name] : []
  if (option.positional) return value.split(/\s+/u).filter(Boolean)
  return value && value !== option.default ? [option.name, value] : []
}

/**
 * Every word a reader's choices add after the subcommand's name, in the order
 * `ordered` sets the options out.
 */
export const argued = (subcommand: Subcommand, chosen: Chosen): string[] =>
  ordered(subcommand.options).flatMap(option => wordsOf(option, valueOf(chosen, option)))

/**
 * The full line a reader types to run the subcommand as they have set it.
 */
export const line = (subcommand: Subcommand, chosen: Chosen): string =>
  [RUNNER, subcommand.name, ...argued(subcommand, chosen)].join(' ')

/**
 * Where a subcommand's controls start, each option resting where the
 * subcommand leaves it, so the task's own line shows before a reader changes
 * anything.
 */
export const started = (subcommand: Subcommand): Chosen =>
  Object.fromEntries(subcommand.options.map(option => [option.name, resting(option)]))

/**
 * The `mise` task line that runs exactly what the reader has set, handing it
 * on after `--`, or nothing where no task runs the subcommand or where the task
 * forwards nothing and the reader has set more.
 */
export function tasked(subcommand: Subcommand, chosen: Chosen): string | null {
  const { task } = subcommand
  if (!task) return null
  const rest = argued(subcommand, chosen)
  if (rest.length > 0 && !task.forwards) return null
  return [`mise run ${task.name}`, ...rest.length > 0 ? ['--', ...rest] : []].join(' ')
}

/**
 * How the task running a subcommand stands beside what a reader has set, per
 * `TaskState`, naming, where the task forwards nothing, every option the reader
 * set that it cannot hand over.
 */
export function taskState(subcommand: Subcommand, chosen: Chosen): TaskState {
  const { task } = subcommand
  if (!task) return { kind: 'none' }
  const ran = tasked(subcommand, chosen)
  if (ran) return { kind: 'same', line: ran }
  return {
    kind    : 'sealed',
    options : ordered(subcommand.options).filter(option => wordsOf(option, valueOf(chosen, option)).length > 0),
    task    : task.name
  }
}
