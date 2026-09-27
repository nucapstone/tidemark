import { describe, expect, it } from 'vitest'

import * as commands from '../../lib/shared/commands.ts'

const OPTION = {
  accepts    : 'Text',
  choices    : [],
  default    : null,
  flag       : false,
  help       : '',
  left       : 'Optional',
  positional : false,
  required   : false
}
/**
 * A subcommand taking an option of every kind, which a task runs with the
 * first day set and the wait for each coat on, passing on the rest.
 */
const PLAN: commands.Subcommand = {
  name    : 'paint rooms plan',
  ran     : '`mise run house:plan` runs it with `--dry --start 2026-01-01`, passing on '
    + 'whatever follows `--`.',
  summary : 'Plans a coat of paint for each room named.',
  task    : { name: 'house:plan', passes: true, sets: { '--dry': '', '--start': '2026-01-01' } },
  usage   : 'paint rooms plan --start DATE [OPTIONS] [ARGS...]',

  options: [
    { ...OPTION, name: 'ROOMS', positional: true },
    { ...OPTION, default: '2', left: 'Default `2`', name: '--coats' },
    { ...OPTION, flag: true, left: 'Off', name: '--dry' },
    { ...OPTION, choices: ['dark', 'light'], default: 'light', left: 'Default `light`', name: '--shade' },
    { ...OPTION, left: 'Required', name: '--start', required: true }
  ]
}
const STARTED = commands.started(PLAN)

describe('where a subcommand starts', () => {
  it('sets each option its task sets as the task sets it, and leaves the rest where they rest', () => {
    expect(STARTED).toStrictEqual({
      '--coats' : '2',
      '--dry'   : true,
      '--shade' : 'light',
      '--start' : '2026-01-01',
      'ROOMS'   : ''
    })
  })

  it('reads as the task’s own bare line, since the reader has set nothing beyond it', () => {
    expect(commands.tasked(PLAN, STARTED)).toBe('mise run house:plan')
  })

  it.each(commands.SUBCOMMANDS.filter(subcommand => subcommand.task))(
    'reads as the bare line of the task that runs $name',
    subcommand => expect(commands.tasked(subcommand, commands.started(subcommand)))
      .toBe(`mise run ${subcommand.task!.name}`)
  )
})

describe('the line a reader types', () => {
  it('opens on the runner and the subcommand, then the options by name, then the words by position', () => {
    expect(commands.line(PLAN, { ...STARTED, '--coats': '3', 'ROOMS': 'hall  kitchen' }))
      .toBe(`${commands.RUNNER} paint rooms plan --coats 3 --dry --start 2026-01-01 hall kitchen`)
  })

  it('leaves out an option set back to where it rests, and a flag turned off', () => {
    expect(commands.argued(PLAN, { ...STARTED, '--dry': false, '--shade': 'light' })).toStrictEqual([
      '--start', '2026-01-01'
    ])
  })

  it('keeps a required option left empty beside a placeholder, so the line shows what it still needs', () => {
    expect(commands.argued(PLAN, {})).toStrictEqual(['--start', '<start>'])
  })
})

describe('the task line beside it', () => {
  it('hands on after `--` whatever the reader sets beyond what the task sets', () => {
    expect(commands.tasked(PLAN, { ...STARTED, '--shade': 'dark', 'ROOMS': 'hall' }))
      .toBe('mise run house:plan -- --shade dark hall')
  })

  it.each([
    { chosen: { ...STARTED, '--start': '2026-02-01' }, moved: 'a value the task sets' },
    { chosen: { ...STARTED, '--dry': false },          moved: 'a flag the task turns on' }
  ])('names no task once the reader moves $moved', ({ chosen }) => {
    expect(commands.tasked(PLAN, chosen)).toBeNull()
  })

  it('names no task once the reader sets more than a task that passes nothing on runs', () => {
    const sealed = { ...PLAN, task: { ...PLAN.task!, passes: false } }
    expect(commands.tasked(sealed, commands.started(sealed))).toBe('mise run house:plan')
    expect(commands.tasked(sealed, { ...commands.started(sealed), '--coats': '3' })).toBeNull()
  })

  it('names no task where none runs the subcommand', () => {
    expect(commands.tasked({ ...PLAN, task: null }, STARTED)).toBeNull()
  })
})
