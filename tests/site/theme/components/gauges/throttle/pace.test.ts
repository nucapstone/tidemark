import { describe, expect, it } from 'vitest'

import { Flow }                                   from '../../../../../../docs/.vitepress/theme/components/gauges/throttle/flow.ts'
import { Pace, TOY, seconds, whole, windowAfter } from '../../../../../../docs/.vitepress/theme/components/gauges/throttle/pace.ts'

/**
 * A toy fetch run `span` seconds on, a tenth of a second at a time.
 */
const run = (flow: Flow, span: number): Flow => {
  for (let at = 0; at < span * 10; at += 1) flow.tick(0.1)
  return flow
}

describe('the rules the throttle draws', () => {
  it.each([[1, 1], [2, 2], [4, 8], [8, 120], [12, 120]])('opens a window of %s refusals at %s s, never past the ceiling', (strikes, window) => {
    expect(windowAfter(strikes)).toBe(window)
  })

  it('takes the whole fetch at once until the host first refuses', () => {
    const pace = new Pace()
    pace.held  = TOY.opening
    expect([pace.taking, pace.full]).toStrictEqual([TOY.opening, false])
  })

  it('halves what the host takes at a refusal and closes it for part of the window', () => {
    const pace = new Pace()
    pace.held  = 8
    pace.refuse(10)
    expect([pace.places, pace.held, pace.strikes, pace.closed > 10, pace.closed <= 11]).toStrictEqual([4, 7, 1, true, true])
  })

  it('adds the reciprocal of what the host takes at an answer, and forgets its refusals', () => {
    const pace = new Pace()
    pace.held  = 8
    pace.refuse(0)
    pace.answer()
    expect([pace.places, pace.strikes, pace.held]).toStrictEqual([4.25, 0, 6])
  })

  it('keeps the host closed through a shorter wait a later refusal draws', () => {
    const pace  = new Pace()
    pace.held   = 2
    pace.closed = 100
    pace.refuse(0)
    expect(pace.closed).toBe(100)
  })

  it('stands full once as many are in flight as the host takes', () => {
    const pace  = new Pace()
    pace.held   = 3
    pace.places = 2.5
    expect(pace.full).toBe(true)
  })

  it.each([[4.25, '4.3 s'], [42.4, '42 s'], [120, '120 s']])('reads %s seconds as %s', (value, read) => {
    expect(seconds(value)).toBe(read)
  })

  it('floors what the host takes', () => {
    expect(whole(3.9)).toBe(3)
  })
})

describe('the toy fetch', () => {
  it('answers every request a willing host lands, and stays open', () => {
    const flow = run(new Flow(() => false, 1), 6)
    expect([flow.closed, flow.peak, flow.pace.places, flow.pool.map(one => one.live)])
      .toStrictEqual([false, 0, null, expect.arrayContaining([true])])
  })

  it('closes on a refusing host, narrows the door, and flies the refused requests back', () => {
    const flow = run(new Flow(() => true, 1), 1.2)
    expect([flow.closed, flow.peak > 0, flow.left > 0, flow.open.count < TOY.opening, flow.pool.map(one => one.back)])
      .toStrictEqual([true, true, true, true, expect.arrayContaining([true])])
  })

  it('opens again once the host answers, sending through the lanes left open', () => {
    let refusing = true
    const flow   = run(new Flow(() => refusing, 1), 1.2)
    refusing     = false
    run(flow, 60)
    expect([flow.closed, flow.left, flow.pace.strikes, flow.peak]).toStrictEqual([false, 0, 0, 0])
  })
})
