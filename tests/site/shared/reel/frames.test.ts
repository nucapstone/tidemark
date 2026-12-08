import { describe, expect, it } from 'vitest'

import { Network }         from '../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import { SETTLING }        from '../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import { Framing, played } from '../../../../docs/.vitepress/lib/shared/reel/frames.ts'
import { REELING }         from '../../../../docs/.vitepress/lib/shared/reel/schemas.ts'

const MOMENTS = played(REELING.delay)

describe('a framing', () => {
  it.each([
    { across: 400, box: [0, 0, 800, 600], down: 300, scale: 2, width: 800 },
    { across: 3, box: [0, 0, 800, 267], down: 1, scale: 800 / 3, width: 800 }
  ])('fills $width pixels across with a drawing $across by $down, whole pixels down', framed => {
    const framing = new Framing(framed.across, framed.down, framed.width)
    expect([framing.box, framing.scale]).toStrictEqual([framed.box, framed.scale])
  })

  it('draws marks at its scale', () => {
    expect(new Framing(400, 300, 800).scaled(['<g/>'])).toBe('<g transform="scale(2)"><g/></g>')
  })
})

describe('the lap a reel plays', () => {
  it('plays the lap after the one the page opens on, the first that runs as every lap after it', () => {
    expect(new Set(MOMENTS.map(({ lap }) => lap))).toStrictEqual(new Set([2]))
  })

  it('steps on one frame at a time from the lap’s start to its close, never wrapping inside it', () => {
    const times = MOMENTS.map(({ time }) => time)
    expect([times[0]! < 0.1, times.at(-1)! > MOMENTS[0]!.network.length - 0.1,
      times.slice(1).filter((time, index) => time <= times[index]!)]).toStrictEqual([true, true, []])
  })

  it('plays the close as the settings it is given tune it', () => {
    const { rings } = SETTLING
    const network   = new Network()
    const once      = { ...SETTLING, rings: { ...rings, stagger: 0 } }
    const closing   = played(REELING.delay, network, once)
      .find(({ time }) => time > network.length - rings.leave / 2)!
    expect(closing.leaving(0.5)).toBe(closing.leaving(network.length - 1))
  })
})
