// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import * as loop          from '../../../../../docs/classroom/presentations/beats/loop.ts'
import { after, holding } from '../../../common/harness/mounting.ts'
import { test }           from '../../../common/presentations/stage.ts'

/**
 * A scene that keeps the time of each frame it is handed, dropping itself
 * from the loop on the frame `last` names.
 */
function kept(last = Infinity): loop.Framed & { times: number[] } {
  const times: number[] = []
  const scene           = {
    times : times,

    frame(now: number) {
      times.push(now)
      if (times.length === last) loop.drop(scene)
    }
  }
  return scene
}

describe('the loop', () => {
  test('draws every scene on each frame at the frame’s own time until it is dropped', async () => {
    const scene = kept()
    loop.add(scene)
    await after(50)
    loop.drop(scene)
    await after(50)
    expect(scene.times).toStrictEqual([16, 32, 48])
  })

  test('draws on the scenes left once one drops itself during a frame', async () => {
    const [leaving, staying] = [kept(1), kept()]
    loop.add(leaving)
    loop.add(staying)
    await after(50)
    loop.drop(staying)
    expect([leaving.times.length, staying.times.length]).toStrictEqual([1, 3])
  })

  test('requests no more frames once nothing is left to draw', async () => {
    const scene = kept()
    loop.add(scene)
    await after(20)
    loop.drop(scene)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('runs the page’s clock on in seconds, and holds it at zero while the site’s drawings hold', async () => {
    const before = loop.seconds()
    await after(1500)
    const ran = Math.round(1000 * (loop.seconds() - before))
    await holding()
    expect([ran, loop.paused(), loop.seconds()]).toStrictEqual([1500, true, 0])
  })
})
