import { describe, expect, it } from 'vitest'

import { played }  from '../../../lib/shared/reel/filmed.ts'
import { REELING } from '../../../lib/shared/reel/schemas.ts'

const MOMENTS = played(REELING.delay)

describe('the lap a reel plays', () => {
  it('plays the lap after the one the page opens on, the first that runs as every lap after it', () => {
    expect(new Set(MOMENTS.map(({ lap }) => lap))).toStrictEqual(new Set([2]))
  })

  it('steps on one frame at a time from the lap’s start to its close, never wrapping inside it', () => {
    const times = MOMENTS.map(({ time }) => time)
    expect([times[0]! < 0.1, times.at(-1)! > MOMENTS[0]!.network.length - 0.1,
      times.slice(1).every((time, index) => time > times[index]!)]).toStrictEqual([true, true, true])
  })
})
