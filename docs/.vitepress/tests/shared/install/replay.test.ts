import { describe, expect, it } from 'vitest'

import session from '../../../lib/rendered/session.json' with { type: 'json' }

import { clamp }     from '../../../lib/shared/drawing/svg.ts'
import { DURATIONS } from '../../../lib/shared/drawing/timing.ts'
import * as replay   from '../../../lib/shared/install/replay.ts'

const NOTE = 'A new terminal opens next.'

/**
 * How long the replay waits before the first line `one` prints, at `pace`.
 */
const firstWait = (one: replay.Command, pace: replay.Pace): number =>
  clamp((one.seconds ?? 0) * 1000, pace.least, pace.most)

/**
 * The time a command line names beside `one`, where it names one.
 */
const timeOf = (one: replay.Command): string | null => one.seconds === null ? null : replay.timed(one.seconds)

/**
 * Each command the replay runs, in the order it starts running them.
 */
const runs = (laid: replay.Laid): string[] => starts(laid).map(at => replay.COMMANDS[laid.beats[at]!.moment.typing]!.command)

/**
 * The beat each command starts running on, in the order the replay runs them.
 */
const starts = (laid: replay.Laid): number[] => [...laid.beats.keys()]
  .filter(at => laid.beats[at]!.moment.running && !laid.beats[at - 1]?.moment.running)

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

  it('runs each command once, in the order the session gives them', () => {
    expect(runs(laid)).toStrictEqual(replay.COMMANDS.map(one => one.command))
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

  it('names each command’s time beside it, and none for a command whose time it never took', () => {
    const commands = laid.windows.flat().filter(line => line.kind === 'command')
    expect(commands.map(line => line.time)).toStrictEqual(replay.COMMANDS.map(timeOf))
  })

  it('ends with every command finished and none running', () => {
    expect(laid.beats.at(-1)!.moment).toMatchObject({ done: replay.COMMANDS.length, running: false })
  })
})

describe('the replay’s pace', () => {
  const laid = replay.laid(0, NOTE)

  it('types each command a letter a beat, then runs it a pause after its last letter', () => {
    const typing = laid.beats.filter(beat => beat.moment.typing === 1)
    const typed  = typing.filter(beat => beat.wait === DURATIONS.type)
    const run    = typing.find(beat => beat.moment.running)!
    expect([typed.map(beat => beat.moment.typed), run.wait]).toStrictEqual([
      Array.from({ length: replay.COMMANDS[1]!.command.length }, (_, at) => at + 1),
      replay.PACE.enters
    ])
  })

  it('waits before each command’s first line as long as it took, inside the bounds it is held to', () => {
    const pace    = { ...replay.PACE, least: 1, most: 60_000 }
    const paced   = replay.laid(0, NOTE, pace)
    const firsts  = starts(paced).map(at => paced.beats[at + 1]!.wait)
    const printed = replay.COMMANDS.map(one => one.printed.length > 0)
    expect(firsts.filter((_, step) => printed[step]))
      .toStrictEqual(replay.COMMANDS.filter(one => one.printed.length > 0).map(one => firstWait(one, pace)))
  })

  it('cuts the wait before the longest command’s first line to the most any beat waits', () => {
    const longest = Math.max(...replay.COMMANDS.map(one => Number(one.seconds)))
    expect([longest * 1000 > replay.PACE.most, Math.max(...laid.beats.map(beat => beat.wait))])
      .toStrictEqual([true, 3200])
  })
})

describe('the replay from the clone', () => {
  const laid = replay.laid(1, NOTE)

  it('opens in one window, the new one, with the installer counted as run', () => {
    expect(laid.beats[0]!.moment).toMatchObject({ active: 1, done: 1, open: true })
    expect(laid.windows[0]).toStrictEqual([])
  })

  it('runs each command of the page’s block alone', () => {
    expect(runs(laid)).toStrictEqual(session.steps.map(step => step.command))
  })
})
