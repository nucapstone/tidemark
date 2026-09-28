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
  readings   : {},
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

describe('the order the line sets options out in', () => {
  it('keeps the options read by name in their declared order and puts the words read by '
   + 'position last', () => {
    expect(commands.ordered(PLAN.options).map(option => option.name)).toStrictEqual([
      '--coats', '--dry', '--shade', '--start', 'ROOMS'
    ])
  })

  it('reads an option left unset at the value it rests at', () => {
    expect(commands.valueOf({}, PLAN.options[1]!)).toBe('2')
    expect(commands.valueOf({ '--coats': '3' }, PLAN.options[1]!)).toBe('3')
  })
})

describe('how the task stands beside the line', () => {
  const sealed = { ...PLAN, task: { ...PLAN.task!, passes: false } }

  it('runs the line as it stands where the reader has set nothing the task would not', () => {
    expect(commands.taskState(PLAN, STARTED)).toStrictEqual({ kind: 'same', line: 'mise run house:plan' })
  })

  it('holds each option the reader moved off where the task sets it', () => {
    expect(commands.taskState(PLAN, { ...STARTED, '--dry': false, '--start': '2026-02-01' })).toMatchObject({
      kind    : 'held',
      options : [{ name: '--dry' }, { name: '--start' }],
      task    : 'house:plan'
    })
  })

  it('leaves out each option a task that passes nothing on cannot hand over', () => {
    expect(commands.taskState(sealed, { ...commands.started(sealed), '--coats': '3', 'ROOMS': 'hall' }))
      .toMatchObject({
        kind    : 'sealed',
        options : [{ name: '--coats' }, { name: 'ROOMS' }],
        task    : 'house:plan'
      })
  })

  it('stands nowhere where no task runs the subcommand', () => {
    expect(commands.taskState({ ...PLAN, task: null }, STARTED)).toStrictEqual({ kind: 'none' })
  })

  it('sets back each value the task sets and keeps the rest where the task passes them on', () => {
    expect(commands.toTask(PLAN, { ...STARTED, '--coats': '3', '--start': '2026-02-01' }))
      .toStrictEqual({ ...STARTED, '--coats': '3' })
  })

  it('sets everything back where the task starts it where the task passes nothing on', () => {
    expect(commands.toTask(sealed, { ...commands.started(sealed), '--coats': '3' }))
      .toStrictEqual(commands.started(sealed))
  })
})
