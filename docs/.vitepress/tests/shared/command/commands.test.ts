import { describe, expect, it } from 'vitest'

import * as commands from '../../../lib/shared/command/commands.ts'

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
 * A subcommand taking an option of every kind, which a task runs forwarding
 * whatever a reader sets.
 */
const PLAN: commands.Subcommand = {
  name    : 'paint rooms plan',
  summary : 'Plans a coat of paint for each room named.',
  task    : { forwards: true, name: 'house:plan' },
  usage   : 'paint rooms plan [OPTIONS] [ARGS...]',

  options: [
    { ...OPTION, name: 'ROOMS', positional: true },
    { ...OPTION, default: '2', left: 'Default `2`', name: '--coats' },
    { ...OPTION, flag: true, left: 'Off', name: '--dry' },
    { ...OPTION, choices: ['dark', 'light'], default: 'light', left: 'Default `light`', name: '--shade' }
  ]
}
const STARTED = commands.started(PLAN)

describe('where a subcommand starts', () => {
  it('starts each option where it rests', () => {
    expect(STARTED).toStrictEqual({
      '--coats' : '2',
      '--dry'   : false,
      '--shade' : 'light',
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
    expect(commands.line(PLAN, { ...STARTED, '--coats': '3', '--dry': true, 'ROOMS': 'hall  kitchen' }))
      .toBe(`${commands.RUNNER} paint rooms plan --coats 3 --dry hall kitchen`)
  })

  it('leaves out an option set back to where it rests, and a flag turned off', () => {
    expect(commands.argued(PLAN, { ...STARTED, '--coats': '3', '--dry': false, '--shade': 'light' }))
      .toStrictEqual(['--coats', '3'])
  })
})

describe('the task line beside it', () => {
  it('hands on after `--` whatever the reader sets', () => {
    expect(commands.tasked(PLAN, { ...STARTED, '--shade': 'dark', 'ROOMS': 'hall' }))
      .toBe('mise run house:plan -- --shade dark hall')
  })

  it('names no task once the reader sets more than a task that forwards nothing runs', () => {
    const sealed = { ...PLAN, task: { ...PLAN.task!, forwards: false } }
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
      '--coats', '--dry', '--shade', 'ROOMS'
    ])
  })

  it('reads an option left unset at the value it rests at', () => {
    expect(commands.valueOf({}, PLAN.options[1]!)).toBe('2')
    expect(commands.valueOf({ '--coats': '3' }, PLAN.options[1]!)).toBe('3')
  })
})

describe('how the task stands beside the line', () => {
  const sealed = { ...PLAN, task: { ...PLAN.task!, forwards: false } }

  it('runs the line as it stands where the reader has set nothing the task would not', () => {
    expect(commands.taskState(PLAN, STARTED)).toStrictEqual({ kind: 'same', line: 'mise run house:plan' })
  })

  it('leaves out each option a task that forwards nothing cannot hand over', () => {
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
})
