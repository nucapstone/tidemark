import reference from './commands.json' with { type: 'json' }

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
 * One subcommand a reader can run, as the render task writes it, where `ran`
 * says which task runs it or that none does.
 */
export interface Subcommand {
  name    : string
  options : readonly Option[]
  ran     : string
  summary : string
  task    : Task | null
  usage   : string
}

/**
 * The `mise` task that runs a subcommand, where `sets` holds each option its
 * command line sets and `passes` whether it hands on what a reader types after
 * the task's name.
 */
interface Task {
  name   : string
  passes : boolean
  sets   : Readonly<Partial<Record<string, string>>>
}

/**
 * How the task running a subcommand stands beside what a reader has set,
 * which is running exactly that line, holding `options` where it sets them
 * although the reader moved them, leaving out `options` it cannot hand on, or
 * nothing where no task runs the subcommand.
 */
export type TaskState =
  | { kind: 'held' | 'sealed', options: readonly Option[], task: string }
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
 * control starts before a task sets it.
 */
const resting = (option: Option): Setting => option.flag ? false : option.default ?? ''

/**
 * What a reader has set an option to, or where it rests where they have set
 * nothing.
 */
export const valueOf = (chosen: Chosen, option: Option): Setting => chosen[option.name] ?? resting(option)

/**
 * The words one option adds to the command line, which are none while it rests
 * where the subcommand would leave it. A required option left empty keeps its
 * name beside a placeholder, so the line shows what it still needs.
 */
export function wordsOf(option: Option, value: Setting): string[] {
  if (typeof value === 'boolean') return value ? [option.name] : []
  if (option.positional) return value.split(/\s+/u).filter(Boolean)
  if (value) return value === option.default ? [] : [option.name, value]
  return option.required ? [option.name, `<${option.name.replace(/^-+/u, '')}>`] : []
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
 * Where a subcommand's controls start, which is what its task runs where one
 * does, and where each option rests otherwise, so the task's own line shows
 * before a reader changes anything.
 */
export const started = (subcommand: Subcommand): Chosen =>
  Object.fromEntries(subcommand.options.map(option => {
    const set = subcommand.task?.sets[option.name]
    return [option.name, set === undefined ? resting(option) : option.flag || set]
  }))

/**
 * The `mise` task line that runs exactly what the reader has set, which holds
 * every option the task sets where the task sets it and hands the rest on
 * after `--`, or nothing where no task runs the subcommand, where the reader
 * has moved an option the task sets, or where the task passes nothing on and
 * the reader has set more.
 */
export function tasked(subcommand: Subcommand, chosen: Chosen): string | null {
  const { task } = subcommand
  if (!task) return null
  const pinned                   = started(subcommand)
  const { free = [], held = [] } = Object.groupBy(subcommand.options, option =>
    option.name in task.sets ? 'held' : 'free')
  if (held.some(option => valueOf(chosen, option) !== pinned[option.name])) return null
  const rest = argued({ ...subcommand, options: free }, chosen)
  if (rest.length > 0 && !task.passes) return null
  return [`mise run ${task.name}`, ...rest.length > 0 ? ['--', ...rest] : []].join(' ')
}

/**
 * How the task running a subcommand stands beside what a reader has set, per
 * `TaskState`, naming every option the reader moved off where the task sets
 * it, or where the task passes nothing on, every option the reader set that it
 * cannot hand over.
 */
export function taskState(subcommand: Subcommand, chosen: Chosen): TaskState {
  const { task } = subcommand
  if (!task) return { kind: 'none' }
  const ran = tasked(subcommand, chosen)
  if (ran) return { kind: 'same', line: ran }
  const pinned = started(subcommand)
  const held   = subcommand.options.filter(option =>
    option.name in task.sets && valueOf(chosen, option) !== pinned[option.name])
  return held.length > 0
    ? { kind: 'held', options: held, task: task.name }
    : {
      kind    : 'sealed',
      options : ordered(subcommand.options).filter(option =>
        !(option.name in task.sets) && wordsOf(option, valueOf(chosen, option)).length > 0),
      task    : task.name
    }
}

/**
 * What a reader has set, moved back to where the subcommand's task runs it,
 * which sets each option the task sets as the task sets it and, where the task
 * passes nothing on, returns every other option to rest.
 */
export const toTask = (subcommand: Subcommand, chosen: Chosen): Chosen => subcommand.task?.passes === false
  ? started(subcommand)
  : { ...chosen, ...Object.fromEntries(Object.entries(started(subcommand))
    .filter(([name]) => name in subcommand.task!.sets)) }
