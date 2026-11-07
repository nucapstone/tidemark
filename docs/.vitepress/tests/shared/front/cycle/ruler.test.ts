import { fmt }                      from '@tidemark/kit/drawing'
import { describe, expect, it, vi } from 'vitest'

import { CRAFT }       from '../../../../lib/shared/front/aloft/aloft.ts'
import { Cycle }       from '../../../../lib/shared/front/cycle/cycle.ts'
import { Network }     from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }       from '../../../../lib/shared/front/cycle/ruler.ts'
import * as schemas    from '../../../../lib/shared/front/cycle/schemas.ts'
import { QUIET, WAYS } from '../../../common/front/cycle.ts'
import * as markup     from '../../../common/harness/markup.ts'

const NETWORK = new Network()
const RULER   = new Ruler(NETWORK, 640)
const SPEC    = schemas.SETTLING.ruler
/**
 * A moment midway between the first pass flying and its burst fading.
 */
const FLYING  = new Cycle(NETWORK, NETWORK.flights[0]!.day + SPEC.burst.days / 2)
const [FIRST, SECOND] = NETWORK.flights as [Network['flights'][number], Network['flights'][number]]

/**
 * The share an opacity attribute reads, on a declared step or written out.
 */
const shareOf = (written: string): number => {
  const [, step] = /--tm-opacity-(\d+)/u.exec(written) ?? []
  return step === undefined ? Number(written) : Number(step) / 100
}

/**
 * Each pass's pin as the ruler draws it at a moment, by the pass's number.
 */
const pins = (drawn: string): Map<string, { lit: number, x: number, y: number }> => new Map(
  markup.elementsIn(drawn).filter(({ node }) => markup.attributeOf(node, 'data-pass')).map(({ node }) => {
    const pin = node.children.find(child => 'tag' in child && child.tag === 'circle')! as typeof node
    return [markup.attributeOf(node, 'data-pass')!, {
      lit : shareOf(markup.attributeOf(pin, 'fill-opacity')!),
      x   : Number(markup.attributeOf(pin, 'cx')),
      y   : Number(markup.attributeOf(pin, 'cy'))
    }]
  }))

/**
 * Where the craft the ruler draws at the moment `FLYING` stands, and the scale
 * it is drawn at.
 */
const crafted = (): number[] => {
  const craft = markup.partOf(markup.elementsIn(RULER.marks({ cycle: FLYING })), 'tr-cycle-craft')
  return markup.numbersOf(markup.attributeOf(craft, 'transform'))
}

/**
 * How far inked the first pass's burst stands `share` of the way through its
 * days.
 */
const inked = (share: number): number => {
  const cycle = new Cycle(NETWORK, FIRST.day + share * SPEC.burst.days)
  const held  = markup.elementsIn(RULER.marks({ cycle }))
  return Number(markup.attributeOf(markup.partOf(held, 'tr-cycle-burst'), 'stroke-opacity'))
}

/**
 * The words an element sets.
 */
const textOf = (node: ReturnType<typeof markup.partsOf>[number]): string =>
  node.children.map(child => 'content' in child ? child.content : '').join('')

/**
 * Where each pass's number stands down the ruler, by the pass's number.
 */
const numbered = (ruler: Ruler): Map<string, number> => new Map(
  markup.partsOf(markup.elementsIn(ruler.marks({})), 'tr-cycle-number')
    .map(node => [textOf(node), Number(markup.attributeOf(node, 'y'))]))

describe('the ruler’s days', () => {
  it('runs the cycle between the craft’s insets, never narrower than its least width', () => {
    expect([RULER.x(0), RULER.x(NETWORK.length)]).toStrictEqual([CRAFT.inset, 640 - CRAFT.inset])
    const narrow = new Ruler(NETWORK, 100)
    expect([narrow.width, narrow.box])
      .toStrictEqual([SPEC.least, [0, 0, SPEC.least, SPEC.height + CRAFT.lane]])
  })

  it('ticks every day and names the first day of each week and the cycle’s last', () => {
    const held = markup.elementsIn(RULER.marks({}))
    expect(markup.partsOf(held, 'tr-cycle-notch')).toHaveLength(NETWORK.days + 1)
    expect(markup.partsOf(held, 'tr-cycle-day').map(node => [markup.attributeOf(node, 'text-anchor'), textOf(node)]))
      .toStrictEqual([['start', 'Day 1'], ['middle', 'Day 8'], ['middle', 'Day 15'], ['end', 'Day 21']])
  })

  it('stands each pass on its day, those flying north above the rule and those flying south below', () => {
    const drawn = pins(RULER.marks({}))
    expect(NETWORK.flights.map(flight => {
      const { x, y } = drawn.get(String(flight.number))!
      return [x, y]
    })).toStrictEqual(NETWORK.flights.map(flight =>
      [Number(RULER.x(flight.day).toFixed(1)), SPEC[flight.way]]))
  })

  it('sets a number further out where its pin stands close to the last one on its side', () => {
    const close = SECOND.day - FIRST.day
    const tight = new Ruler(NETWORK, SPEC.close / 2 * NETWORK.length / close + 2 * CRAFT.inset)
    const loose = new Ruler(NETWORK, SPEC.close * 2 * NETWORK.length / close + 2 * CRAFT.inset)
    expect([FIRST.way, SECOND.way]).toStrictEqual(['north', 'north'])
    expect([numbered(tight).get(String(SECOND.number)), numbered(loose).get(String(SECOND.number))])
      .toStrictEqual([SPEC.north - SPEC.named.far, SPEC.north - SPEC.named.near])
  })

  it('sets a number back near its pin where the one before it on its side already stands far', () => {
    const { cap, far, near } = SPEC.named
    const south              = NETWORK.flights.filter(flight => !flight.north).slice(0, 3)
    const drawn              = numbered(new Ruler(NETWORK, 300))
    expect(south.map(flight => drawn.get(String(flight.number))))
      .toStrictEqual([near, far, near].map(out => SPEC.south + out + cap))
  })
})

describe('the ruler at each moment', () => {
  it.each([
    { moment: {},                            standing: 'at rest' },
    { moment: { pointed: NETWORK.most[0]! }, standing: 'with a place pointed at' }
  ])('stands its stems, pins, and numbers on declared opacities $standing', ({ moment }) => {
    const written = markup.elementsIn(RULER.marks(moment)).flatMap(({ node }) =>
      node.props.filter(prop => prop.name.endsWith('opacity')).map(prop => markup.attributeOf(node, prop.name)!))
    expect(written.length).toBeGreaterThan(0)
    expect(written.filter(one => !one.startsWith('var(--tm-opacity-'))).toStrictEqual([])
  })

  it('lights every pin alike while nothing moves', () => {
    expect(new Set([...pins(RULER.marks({})).values()].map(pin => pin.lit)))
      .toStrictEqual(new Set([SPEC.lit.rest]))
  })

  it('lights the passes covering the place pointed at, and sets every other back', () => {
    const place = NETWORK.most[0]!
    const lit   = pins(RULER.marks({ pointed: place }))
    expect(NETWORK.flights.map(flight => lit.get(String(flight.number))!.lit))
      .toStrictEqual(NETWORK.flights.map(flight => [SPEC.lit.waiting, 1][Number(flight.covers.includes(place.station))]!))
  })

  it('lights a pass as it flies and bursts a ring from its pin', () => {
    const cycle = new Cycle(NETWORK, FIRST.day + SPEC.burst.days + 0.1)
    const held  = markup.elementsIn(RULER.marks({ cycle }))
    const lit   = pins(RULER.marks({ cycle }))
    expect(markup.partsOf(held, 'tr-cycle-burst')).toHaveLength(1)
    expect(lit.get(String(SECOND.number))!.lit).toBeGreaterThan(lit.get(String(FIRST.number))!.lit)
    expect(lit.get(String(NETWORK.flights.at(-1)!.number))!.lit).toBe(SPEC.lit.waiting)
  })

  it.each([
    ['lights a pin halfway as its pass nears, halfway through the rise before its day',
      FIRST.day - SPEC.lit.rise / 2, 0.5],
    ['sets every pin back as the cycle’s close carries the rings off', NETWORK.length - 1e-6, SPEC.lit.waiting]
  ])('%s', (_, time, lit) => {
    const drawn = pins(RULER.marks({ cycle: new Cycle(NETWORK, time) }))
    expect(drawn.get(String(FIRST.number))!.lit).toBeCloseTo(lit, 3)
  })

  it('inks a burst in over the first sixth of its days, so it never starts at its full ink', () => {
    expect([inked(0.01) < 0.05, inked(1 / 6)]).toStrictEqual([true, Number((5 / 6).toFixed(3))])
  })

  it('bursts no ring on the opening lap, whose passes flew before the page drew them', () => {
    expect(RULER.marks({ cycle: Cycle.closing(NETWORK) })).not.toContain('tr-cycle-burst')
  })
})

describe('the craft the playhead flies', () => {
  it('flies the craft at the clock’s day, over the ruler in the middle of its lane', () => {
    expect(crafted()).toStrictEqual([Number(RULER.x(FLYING.time).toFixed(1)), -CRAFT.lane / 2, CRAFT.scale])
  })

  it('opens the craft’s two half swaths beneath it while the cycle runs', () => {
    const held = markup.elementsIn(RULER.marks({ cycle: FLYING }))
    expect(['tr-cycle-craft', 'tr-cycle-wash'].map(tag => markup.partsOf(held, tag).length))
      .toStrictEqual([1, 2])
  })

  it('draws no craft while nothing moves', () => {
    expect(RULER.marks({})).not.toContain('tr-cycle-craft')
  })

  it('lowers the ruler’s marks beneath the lane its craft flies, in the paint of the passes’ swaths', () => {
    const [marks] = markup.elementsIn(RULER.marks({}))
    const read    = ['class', 'transform'].map(named => markup.attributeOf(marks!.node, named))
    expect([RULER.box[3], ...read])
      .toStrictEqual([SPEC.height + CRAFT.lane, 'tr-cycle-swath', `translate(0 ${CRAFT.lane})`])
  })
})

describe('the way each pass flies on the ruler', () => {
  it('names each pass’s way beside its pin and burst, and the flying pass’s way beside the craft', () => {
    const held  = markup.elementsIn(RULER.marks({ cycle: FLYING }))
    const ways  = held.filter(({ node }) => markup.attributeOf(node, 'data-pass'))
      .map(({ node }) => markup.attributeOf(node, 'class'))
    const burst = markup.partOf(held, 'tr-cycle-burst')
    const head  = held[0]!.node.children.at(-1) as typeof burst
    expect([ways, markup.attributeOf(burst, 'class'), markup.attributeOf(head, 'class')]).toStrictEqual([
      NETWORK.flights.map(flight => `tm-cycle-${flight.way}`),
      `tr-cycle-burst tm-cycle-${FIRST.way}`,
      `tm-cycle-${FLYING.flying.way}`
    ])
  })
})

describe('the marks the widget keeps', () => {
  it('lays the rule among its marks', () => {
    expect(RULER.marks({})).toContain(RULER.rule)
  })

  it.each([
    { part: 'the rule', read: (ruler: Ruler) => ruler.rule, spied: (ruler: Ruler) => vi.spyOn(ruler, 'x') },
    { part: 'the craft', read: (ruler: Ruler) => ruler.craft(FLYING), spied: () => vi.spyOn(SPEC.playhead, 'head') }
  ])('draws $part once however often it is read', ({ read, spied }) => {
    const ruler   = new Ruler(NETWORK, 640)
    const drawing = spied(ruler)
    read(ruler)
    const drawn = drawing.mock.calls.length
    read(ruler)
    expect([drawn > 0, drawing.mock.calls.length]).toStrictEqual([true, drawn])
  })

  it('draws the craft again for the other way', () => {
    const ruler   = new Ruler(NETWORK, 640)
    const drawing = vi.spyOn(SPEC.playhead, 'head')
    const drawn   = WAYS.map(([, flight]) => ruler.craft(new Cycle(NETWORK, flight.day)))
    expect(drawing).toHaveBeenCalledTimes(2)
    expect(drawn[0]).not.toBe(drawn[1])
  })

  it('stands a pass’s line on its pin, lane included, its dot written to the places a drawing rounds to', () => {
    const { dot, group } = RULER.pins({ cycle: FLYING })[0]!
    const [x, y]         = RULER.pin(NETWORK.flight(Number(group['data-pass'])))
    const lane           = Number(/translate\(0 (?<lane>[\d.]+)\)/u.exec(String(RULER.held.transform))?.groups?.lane)
    expect([x, y - lane].map(fmt)).toStrictEqual([dot.cx, dot.cy])
  })

  it('bursts a ring from a pass only while it flies', () => {
    expect(RULER.bursts(FLYING)).toHaveLength(1)
    expect(RULER.bursts(new Cycle(NETWORK, QUIET))).toHaveLength(0)
  })
})
