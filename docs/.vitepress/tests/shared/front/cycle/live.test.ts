import { fixed }                from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Cycle }                           from '../../../../lib/shared/front/cycle/cycle.ts'
import { Frame }                           from '../../../../lib/shared/front/cycle/frame.ts'
import { Live }                            from '../../../../lib/shared/front/cycle/live.ts'
import { Ruler }                           from '../../../../lib/shared/front/cycle/ruler.ts'
import { SETTLING }                        from '../../../../lib/shared/front/cycle/schemas.ts'
import { Stood }                           from '../../../../lib/shared/front/cycle/stood.ts'
import { LAYOUT, NAMES, NETWORK, flownAt } from '../../../common/front/cycle.ts'

const { draw, lead } = SETTLING.trace
const RULER          = new Ruler(NETWORK, 640)
const STOOD          = new Stood([1000, 800], 1, [0, 0], [0, 500])
/**
 * The first ring the cycle lands, and the key its marks carry.
 */
const RING = new Cycle(NETWORK, 0).rings.toSorted((one, other) => one.landing - other.landing)[0]!
const KEY  = `${RING.number}-${RING.place.station}`

const live = (time: number): Live => new Live(flownAt(time))

describe('the rings the widget keeps', () => {
  it.each([
    { after: -lead / 2, stands: false },
    { after: 0, stands: false },
    { after: draw / 2, stands: false },
    { after: draw, stands: true }
  ])('holds a ring $after days past its landing back unless its line has closed it: $stands', ({ after, stands }) => {
    expect(live(RING.landing + after).rings.some(ring => ring.key === KEY)).toBe(stands)
  })

  it('stands every ring settled where no cycle runs', () => {
    expect(new Live(new Frame(NETWORK, LAYOUT)).rings).toHaveLength(NETWORK.ringed.length)
  })

  it('stands a ring at the radius the layout gives it', () => {
    const ring = live(RING.landing + draw).rings.find(one => one.key === KEY)!
    expect(ring.r).toBe(fixed(LAYOUT.ring(RING.order), 2))
  })

  it('draws no ring the close has wholly carried off', () => {
    expect(live(NETWORK.length - 0.001).rings.length).toBeLessThan(NETWORK.ringed.length)
  })
})

describe('the lines the widget keeps', () => {
  it.each([
    { after: -lead - 0.01, runs: false },
    { after: -lead / 2, runs: true },
    { after: 0, runs: true },
    { after: draw - 0.01, runs: true },
    { after: draw + 0.01, runs: false }
  ])('runs a line $after days from its landing: $runs', ({ after, runs }) => {
    expect(live(RING.landing + after).traces(RULER, STOOD).some(trace => trace.key === KEY)).toBe(runs)
  })

  it('sets a line off from its pass’s pin in the hue of the way it flies', () => {
    const flight  = NETWORK.flight(RING.number)
    const [x, y]  = STOOD.ruled(RULER.pin(flight))
    const trace   = live(RING.landing).traces(RULER, STOOD).find(one => one.key === KEY)!
    expect(String(trace.d).startsWith(`M${fixed(x, 3)} ${fixed(y, 3)} `)).toBe(true)
    expect(String(trace.class).split(' ')).toStrictEqual(['tr-cycle-trace', `tr-cycle-trace-${flight.way}`])
  })

  it.each([
    { name: 'no cycle', frame: new Frame(NETWORK, LAYOUT) },
    { name: 'a place pointed at', frame: new Frame(NETWORK, LAYOUT, { cycle: new Cycle(NETWORK, RING.landing), pointed: RING.place }) }
  ])('runs none under $name', ({ frame }) => {
    expect(new Live(frame).traces(RULER, STOOD)).toStrictEqual([])
  })

  it('runs none for a ring the close has wholly carried off', () => {
    const spent = new Live(flownAt(NETWORK.length - 0.001)).traces(RULER, STOOD)
    expect(spent.every(trace => Number(trace.opacity) > 0)).toBe(true)
  })
})

describe('what stands still of the plate', () => {
  it('stays one drawing whatever moment of the cycle it is asked at', () => {
    expect(live(RING.landing).standing(NAMES)).toStrictEqual(live(RING.landing + 5).standing(NAMES))
  })

  it('names the gradient each pass’s light rises along, where its front stands inside the plate', () => {
    const flying = NETWORK.flights[0]!
    const shone  = live(flying.day + 0.2).shone(NAMES)
    expect(shone.map(pass => pass.number)).toContain(flying.number)
    expect(shone.find(pass => pass.number === flying.number)!.rise?.id).toBe(`${NAMES.shore}-front-${flying.number}-rise`)
  })

  it('reads the rising light’s stops from the light that lays it', () => {
    expect(live(0).risen).toContain('stop-opacity="1"')
  })
})
