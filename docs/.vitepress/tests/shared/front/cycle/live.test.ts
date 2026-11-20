import { type Attributes, fixed } from '@tidemark/kit/drawing'
import { describe, expect, it }   from 'vitest'

import { Cycle }                           from '../../../../lib/shared/front/cycle/cycle.ts'
import { Frame }                           from '../../../../lib/shared/front/cycle/frame.ts'
import { Layout }                          from '../../../../lib/shared/front/cycle/layout.ts'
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

/**
 * A place a reader points at, and the rings the widget keeps while they do.
 */
const POINTED = NETWORK.most[0]!
const HELD    = new Live(new Frame(NETWORK, LAYOUT, { pointed: POINTED })).rings
/**
 * A moment most of the way through carrying the cycle's first ring off.
 */
const CLOSING = NETWORK.length - SETTLING.rings.leave - SETTLING.rings.stagger + 0.9
/**
 * A widget standing its plate 1.5 pixels to a unit away from the corner of its box.
 */
const SCALE  = 1.5
const SCALED = new Stood([1000, 800], SCALE, [12, 34], [0, 500])
const LAID   = new Layout(NETWORK.plate, { scale: SCALE, size: [960, 720] })
/**
 * The ring's side, center height, far side, and radius a line's path writes.
 */
const RINGED = /Q\S+ \S+ (?<near>\S+) (?<y>\S+) A(?<radius>\S+) \S+ 0 1 \d (?<far>\S+) /u
/**
 * Every line a lap runs, sampled through it, beside how far its path's ring
 * misses where the ring it lands stands in the widget's box and how wide.
 */
const LINES = Map.groupBy(Array.from({ length: 800 }, (_, step) => new Cycle(NETWORK, step * NETWORK.length / 800)).flatMap(cycle => {
  const marks = new Live(new Frame(NETWORK, LAID, { cycle })).traces(RULER, SCALED)
  return cycle.running.filter(({ leave }) => leave < 0.995).map(({ leave, ring }, at) => {
    const [x, y]  = SCALED.plated(NETWORK.plate.written(ring.place).map(Number) as [number, number])
    const radius  = SCALE * Number(fixed(LAID.ring(ring.order) * (1 + SETTLING.rings.carry * leave), 2))
    const written = RINGED.exec(String(marks[at]!.d))!.groups!
    return {
      carried : leave > 0,
      outer   : ring.order > 0,
      miss    : Math.max(
        Math.abs((Number(written.near) + Number(written.far)) / 2 - x),
        Math.abs(Number(written.y) - y),
        Math.abs(Number(written.radius) - radius)
      )
    }
  })
}), line => `${line.carried} ${line.outer}`)

const live = (time: number): Live => new Live(flownAt(time))

describe('the rings the widget keeps', () => {
  it.each([
    { after: -lead / 2, stands: false },
    { after: 0, stands: false },
    { after: draw / 2, stands: false },
    { after: draw, stands: true }
  ])('holds a ring $after days past its landing back unless its line has closed it: $stands', ({ after, stands }) => {
    expect(live(RING.landing + after).rings.map(ring => ring.key).includes(KEY)).toBe(stands)
  })

  it('stands every ring settled where no cycle runs', () => {
    expect(new Live(new Frame(NETWORK, LAYOUT)).rings).toHaveLength(NETWORK.ringed.length)
  })

  it('stands a ring at the radius the layout gives it', () => {
    const ring = live(RING.landing + draw).rings.find(one => one.key === KEY)!
    expect(ring.r).toBe(fixed(LAYOUT.ring(RING.order), 2))
  })

  it('draws no ring the close has wholly carried off', () => {
    const { rings } = live(NETWORK.length - 0.001)
    expect(rings.length).toBeLessThan(NETWORK.ringed.length)
    expect(rings.filter(ring => !(Number(ring['stroke-opacity']) > 0.005))).toStrictEqual([])
  })

  it.each([
    { chosen: (station: unknown) => station === POINTED.station, name: 'the place pointed at', opacity: undefined },
    { chosen: (station: unknown) => station !== POINTED.station, name: 'every other place', opacity: 'var(--tm-opacity-22)' }
  ])('sets $name at opacity $opacity', ({ chosen, opacity }) => {
    const kept = HELD.filter(ring => chosen(ring['data-station']))
    expect(new Set(kept.map(ring => ring.opacity))).toStrictEqual(new Set([opacity]))
  })

  it.each([
    { grows: 'wider', read: (ring: Attributes) => Number(ring.r), sign: 1 },
    { grows: 'fainter', read: (ring: Attributes) => Number(ring['stroke-opacity']), sign: -1 }
  ])('carries a ring off $grows as the close reaches it', ({ read, sign }) => {
    const [carried, resting] = [CLOSING, CLOSING - 0.9].map(time => read(live(time).rings[0]!))
    expect(Math.sign(carried! - resting!)).toBe(sign)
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
    expect(live(RING.landing + after).traces(RULER, STOOD).map(trace => trace.key).includes(KEY)).toBe(runs)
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
    expect(spent.filter(trace => !(Number(trace.opacity) > 0))).toStrictEqual([])
  })
})

describe('where a line ends', () => {
  it.each([
    { carried: false, name: 'a first ring', outer: false },
    { carried: false, name: 'an outer ring', outer: true },
    { carried: true, name: 'an outer ring the close carries off', outer: true }
  ])('goes around $name where the plate stands it and as wide', ({ carried, outer }) => {
    const misses = LINES.get(`${carried} ${outer}`)!.map(line => line.miss)
    expect(Math.max(...misses)).toBeLessThan(0.01)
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
