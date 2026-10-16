import { describe, expect, it } from 'vitest'

import session from '../../../lib/rendered/session.json' with { type: 'json' }

import * as replay   from '../../../lib/shared/install/replay.ts'
import { DURATIONS } from '../../../lib/shared/timing.ts'

const NOTE = 'A new terminal opens next.'

/**
 * How long the replay waits before the first line `one` prints, at `pace`.
 */
const firstWait = (one: replay.Command, pace: replay.Pace): number =>
  Math.min(pace.most, Math.max(pace.least, (one.seconds ?? 0) * 1000 * pace.scale))

/**
 * The time a command line names beside `one`, where it names one.
 */
const timeOf = (one: replay.Command): string | null => one.seconds === null ? null : replay.timed(one.seconds)

/**
 * Each moment the replay waits at the prompt, by the command waiting there.
 */
const waitsOn = (laid: replay.Laid): string[] => laid.beats
  .filter(beat => beat.moment.waiting)
  .map(beat => replay.COMMANDS[beat.moment.typing]!.command)

describe('the commands the replay types', () => {
  it('types the installer a Mac takes ahead of each command the page’s block gives', () => {
    expect(replay.COMMANDS.map(one => one.command)).toStrictEqual([
      session.installer, ...session.steps.map(step => step.command)
    ])
  })

  it('stands in the clone’s folder only once the command entering it has run', () => {
    const entering = replay.COMMANDS.findIndex(one => one.command === `cd ${replay.CLONE}`)
    expect([replay.dirAfter(entering), replay.dirAfter(entering + 1)]).toStrictEqual(['~', replay.CLONE])
  })

  it.each([
    { seconds: 0.02,  time: '20 ms'  },
    { seconds: 7.75,  time: '7.8 s'  },
    { seconds: 33.69, time: '33.7 s' }
  ])('names $seconds seconds as a prompt gives them, $time', ({ seconds, time }) => {
    expect(replay.timed(seconds)).toBe(time)
  })
})

describe('the replay from the installer', () => {
  const laid = replay.laid(0, NOTE)

  it('waits at the prompt once for each command, in the order the session gives them', () => {
    expect(waitsOn(laid)).toStrictEqual(replay.COMMANDS.map(one => one.command))
  })

  it('types each command a letter a beat before it waits', () => {
    const typed = laid.beats.filter(beat => beat.moment.typing === 1).filter(beat => beat.wait === DURATIONS.type)
    expect(typed.map(beat => beat.moment.typed)).toStrictEqual(
      Array.from({ length: replay.COMMANDS[1]!.command.length }, (_, at) => at + 1))
  })

  it('prints the note in place of the installer’s output, then opens the new window for the rest', () => {
    const [first, second] = laid.windows
    expect(first.map(line => line.kind)).toStrictEqual(['command', 'note'])
    expect(first[1]).toStrictEqual({ kind: 'note', text: NOTE })
    expect(second.filter(line => line.kind === 'command').map(line => line.text))
      .toStrictEqual(session.steps.map(step => step.command))
  })

  it('opens the new window once the installer has finished, and types in it from then on', () => {
    const opening = laid.beats.findIndex(beat => beat.moment.open)
    expect(laid.beats[opening - 1]!.moment.done).toBe(1)
    expect(laid.beats.slice(opening).every(beat => beat.moment.active === 1)).toBe(true)
  })

  it('prints every line each command printed under it, in the window it ran in', () => {
    const printed = laid.windows[1].filter(line => line.kind === 'out')
    expect(printed.map(line => line.runs))
      .toStrictEqual(session.steps.flatMap(step => step.printed))
  })

  it('waits before each command’s first line for a share of its time, inside the bounds it is held to', () => {
    const pace    = { ...replay.PACE, least: 111, most: 999 }
    const printed = replay.COMMANDS.filter(one => one.printed.length > 0)
    expect(printed.map(one => firstWait(one, pace)).filter(wait => !replay.laid(0, NOTE, pace).beats.some(beat =>
      beat.wait === wait))).toStrictEqual([])
  })

  it('names each command’s time beside it, and none for a command whose time it never took', () => {
    const commands = laid.windows.flat().filter(line => line.kind === 'command')
    expect(commands.map(line => line.time)).toStrictEqual(replay.COMMANDS.map(timeOf))
  })

  it('ends with every command finished and none running', () => {
    expect(laid.beats.at(-1)!.moment).toMatchObject({ done: replay.COMMANDS.length, running: false })
  })
})

describe('the replay from the clone', () => {
  const laid = replay.laid(1, NOTE)

  it('opens in one window, the new one, with the installer counted as run', () => {
    expect(laid.beats[0]!.moment).toMatchObject({ active: 1, done: 1, open: true })
    expect(laid.windows[0]).toStrictEqual([])
  })

  it('waits on each command of the page’s block alone', () => {
    expect(waitsOn(laid)).toStrictEqual(session.steps.map(step => step.command))
  })
})
