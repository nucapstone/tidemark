// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { Course }                                from '../../../../../../docs/.vitepress/lib/shared/gauges/lanes/course.ts'
import { Route }                                 from '../../../../../../docs/.vitepress/lib/shared/gauges/lanes/route.ts'
import { Run }                                   from '../../../../../../docs/.vitepress/theme/components/gauges/lanes/run.ts'
import { asking, frames, holding, scoped, test } from '../../../../common/harness/mounting.ts'

const ROUTE = new Route([
  { seat: 'look', step: 'look' },
  { seat: 'saved', step: 'saved', yes: true },
  { seat: 'refresh', step: 'refresh', yes: false }
])
/**
 * A course 1200 long, round three boxes 300 long each with links 150 long
 * between them.
 */
const COURSE = laid(300, 150)

/**
 * A course down the route, each box's round `round` long and each link
 * `link` long.
 */
function laid(round: number, link: number): Course {
  return Course.along(ROUTE, key => ROUTE.has(key) ? round : link)
}

const running = (): Run => scoped(() => new Run())

describe('the dot’s run down the route', () => {
  test('plays a course it is given from where it is sent, and lands at its end', () => {
    const run = running()
    run.lay(COURSE, 450)
    expect([run.travelled.value, run.playing.value]).toStrictEqual([450, true])
    frames(3)
    expect([run.travelled.value, run.playing.value, run.landed]).toStrictEqual([1200, false, true])
  })

  test('pauses where it runs, plays on from there, and plays again from the head once landed', () => {
    const run = running()
    run.lay(COURSE)
    frames(0.5)
    run.toggle()
    const paused = run.travelled.value
    run.toggle()
    frames(3)
    run.toggle()
    expect([Math.sign(paused), Math.sign(1200 - paused), run.travelled.value, run.playing.value])
      .toStrictEqual([1, 1, 0, true])
  })

  test('follows a drag at once, and eases to a step a reader presses', () => {
    const run = running()
    run.rest(COURSE)
    run.seek(0.5, false)
    const dragged = run.travelled.value
    run.seek(2, true)
    const set = run.travelled.value
    frames(2)
    expect([dragged, set, run.travelled.value, run.playing.value]).toStrictEqual([225, 225, 1200, false])
  })

})

describe('the dot’s run as the course changes beneath it', () => {
  test('keeps the step it stood at on a course measured again, and plays on where it was playing', () => {
    const run   = running()
    const twice = laid(600, 300)
    run.rest(COURSE)
    run.seek(1, false)
    run.relay(twice)
    const kept = run.travelled.value
    run.play(kept)
    run.relay(COURSE)
    expect([kept, run.step.value, run.playing.value]).toStrictEqual([900, 1, true])
  })

  test('rests with the whole route drawn, counting every box reached', () => {
    const run = running()
    run.rest(COURSE)
    expect([run.travelled.value, run.reached.value, run.step.value]).toStrictEqual([1200, 2, 2])
  })

  test('lands at once for a reader who prefers reduced motion', async () => {
    const run = running()
    await asking('reduce')
    run.lay(COURSE)
    expect([run.travelled.value, run.playing.value]).toStrictEqual([1200, false])
  })
})

describe('the dot’s run while the site’s drawings hold', () => {
  test('lands at once while the site’s drawings hold', async () => {
    const run = running()
    await holding()
    run.lay(COURSE)
    expect([run.travelled.value, run.playing.value]).toStrictEqual([1200, false])
  })

  test.each([
    {
      begun : 0.5,
      move  : 'a run',
      start : (run: Run) => { run.lay(COURSE) },
      to    : COURSE.total
    },
    {
      begun : 0.05,
      move  : 'an ease to a step a reader pressed',
      start : (run: Run) => { run.seek(1, true) },
      to    : COURSE.lengthAt(1)
    }
  ])('holds $move under way where it stands while the drawings hold, and plays it on from '
   + 'there', async ({ begun, start, to }) => {
    const run = running()
    run.rest(COURSE)
    start(run)
    frames(begun)
    await holding()
    const held = run.travelled.value
    frames(1)
    const still = run.travelled.value
    await holding(false)
    frames(3)
    expect([still === held, held === to, run.travelled.value]).toStrictEqual([true, false, to])
  })

  test.each([
    { after: 'pauses it', settle: (run: Run) => { frames(0.5); run.toggle() } },
    { after: 'drags it',  settle: (run: Run) => { frames(3); run.seek(0.5, false) } }
  ])('keeps the dot where a reader $after once the drawings hold and play again', async ({ settle }) => {
    const run = running()
    run.lay(COURSE)
    settle(run)
    const stood = run.travelled.value
    await holding()
    await holding(false)
    frames(3)
    expect([run.travelled.value, run.playing.value]).toStrictEqual([stood, false])
  })
})
