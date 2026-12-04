// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { Course }       from '../../../../../../docs/.vitepress/lib/shared/gauges/lanes/course.ts'
import { LANES }        from '../../../../../../docs/.vitepress/lib/shared/gauges/lanes/schemas.ts'
import type { Reading } from '../../../../../../docs/.vitepress/theme/components/gauges/lanes/reading.ts'
import { newReading }   from '../../../../common/gauges/lanes.ts'
import { frames, test } from '../../../../common/harness/mounting.ts'

/**
 * The course the route listed alone lays, a step of the lanes' own length for
 * each box.
 */
const listed = (held: Reading): Course => Course.even(held.route.value, LANES.run.step)

describe('what the lanes show at a moment', () => {
  test('opens on the route an everyday rerun takes, lighting nothing', () => {
    const held = newReading()
    expect([held.situation.value.everyday, held.lit.value]).toStrictEqual([true, undefined])
  })

  test('lights what a held mark touches, and lets it go', () => {
    const held = newReading()
    held.hold({ seat: 'refresh' })
    const lit = held.lit.value!.seats
    held.hold()
    expect([lit.has('saved'), held.held.value]).toStrictEqual([true, undefined])
  })

  test('keeps the mark it holds where the same mark is held again', () => {
    const held  = newReading()
    const first = { seat: 'refresh', yes: true }
    held.hold(first)
    held.hold({ seat: 'refresh', yes: true })
    expect(held.held.value).toBe(first)
  })

  test('takes an answer the other way at a question a reader may answer, and at no other', () => {
    const held = newReading()
    held.take('look')
    held.take('keep')
    const unmoved = held.route.value.seats.length
    held.take('differs')
    expect([unmoved, held.route.value.seats.at(-1)]).toStrictEqual([11, 'keep'])
  })

  test('sets every answer back to the everyday one', () => {
    const held = newReading()
    held.take('saved')
    held.reset()
    expect(held.situation.value.everyday).toBe(true)
  })
})

describe('the course the lanes lay', () => {
  test('rests at the route’s end until the lanes are first seen, and plays from its head then', () => {
    const held = newReading()
    held.laid(listed(held))
    const resting = held.run.travelled.value
    held.see()
    expect([resting, held.run.travelled.value, held.run.playing.value]).toStrictEqual([1980, 0, true])
  })

  test('plays a new route from the question the answer was taken at', () => {
    const held = newReading()
    held.see()
    held.laid(listed(held))
    held.take('differs')
    held.laid(listed(held))
    expect([held.run.travelled.value, held.run.playing.value]).toStrictEqual([6 * LANES.run.step, true])
  })

  test('keeps the dot’s step where the same route is measured again', () => {
    const held = newReading()
    held.see()
    held.laid(listed(held))
    frames(4)
    held.laid(Course.even(held.route.value, 2 * LANES.run.step))
    expect([held.run.step.value, held.run.playing.value]).toStrictEqual([10, false])
  })
})
