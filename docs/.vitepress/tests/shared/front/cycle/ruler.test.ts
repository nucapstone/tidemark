import { describe, expect, it } from 'vitest'

import { type Aloft, CRAFT } from '../../../../lib/shared/front/aloft/aloft.ts'
import { PLAYHEADS }         from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }             from '../../../../lib/shared/front/cycle/cycle.ts'
import { Network }           from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }             from '../../../../lib/shared/front/cycle/ruler.ts'
import * as schemas          from '../../../../lib/shared/front/cycle/schemas.ts'
import * as markup           from '../../../common/harness/markup.ts'

const NETWORK = new Network()
const RULER   = new Ruler(NETWORK, 640)
const SPEC    = schemas.SETTLING.ruler
/**
 * A moment midway between the first pass flying and its burst fading.
 */
const FLYING  = new Cycle(NETWORK, NETWORK.flights[0]!.day + SPEC.burst.days / 2)
const [FIRST, SECOND] = NETWORK.flights as [Network['flights'][number], Network['flights'][number]]
/**
 * Every playhead the ruler can mark the day by, the bar first, by name, beside
 * the lane its craft flies in, how far in from each end its days run, and how
 * its marks open.
 */
const PLAYED = [
  ['bar', undefined, 0, SPEC.inset, '<path'],
  ...Object.entries(PLAYHEADS).map(([name, playhead]) => [name, playhead, CRAFT.lane, CRAFT.inset,
    `<g class="tm-cycle-aloft tm-cycle-${playhead.paint}" transform="translate(0 ${CRAFT.lane})">`] as const)
] as const

/**
 * Each pass's pin as the ruler draws it at a moment, by the pass's number.
 */
const pins = (drawn: string): Map<string, { lit: number, y: number }> => new Map(
  markup.elementsIn(drawn).filter(({ node }) => markup.attributeOf(node, 'data-pass')).map(({ node }) => {
    const pin = node.children.find(child => 'tag' in child && child.tag === 'circle')! as typeof node
    return [markup.attributeOf(node, 'data-pass')!, {
      lit : Number(markup.attributeOf(pin, 'fill-opacity')),
      y   : Number(markup.attributeOf(pin, 'cy'))
    }]
  }))

/**
 * The ruler 640 pixels wide marking the cycle's day by `playhead`.
 */
const headed = (playhead?: Aloft): Ruler => new Ruler(NETWORK, 640, schemas.headed(playhead).ruler)

/**
 * How many of each playhead's marks the ruler draws at the moment `FLYING`,
 * by the class each carries.
 */
const playing = (playhead?: Aloft): Record<string, number> => {
  const held = markup.elementsIn(headed(playhead).marks({ cycle: FLYING }))
  const tags = ['tm-cycle-cursor', 'tm-cycle-craft', 'tm-cycle-wash']
  return Object.fromEntries(tags.map(tag => [tag, markup.partsOf(held, tag).length]))
}

/**
 * Where the craft a ruler draws at the moment `FLYING` stands, and the scale
 * it is drawn at.
 */
const crafted = (ruler: Ruler): number[] => {
  const craft = markup.partOf(markup.elementsIn(ruler.marks({ cycle: FLYING })), 'tm-cycle-craft')
  return markup.numbersOf(markup.attributeOf(craft, 'transform'))
}

/**
 * How far inked the first pass's burst stands `share` of the way through its
 * days.
 */
const inked = (share: number): number => {
  const cycle = new Cycle(NETWORK, FIRST.day + share * SPEC.burst.days)
  const held  = markup.elementsIn(RULER.marks({ cycle }))
  return Number(markup.attributeOf(markup.partOf(held, 'tm-cycle-burst'), 'stroke-opacity'))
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
  markup.partsOf(markup.elementsIn(ruler.marks({})), 'tm-cycle-number')
    .map(node => [textOf(node), Number(markup.attributeOf(node, 'y'))]))

describe('the ruler’s days', () => {
  it('runs the cycle between its insets, never narrower than its least width', () => {
    expect([RULER.x(0), RULER.x(NETWORK.length)]).toStrictEqual([SPEC.inset, 640 - SPEC.inset])
    const narrow = new Ruler(NETWORK, 100)
    expect([narrow.width, narrow.box]).toStrictEqual([SPEC.least, [0, 0, SPEC.least, SPEC.height]])
  })

  it('ticks every day and names the first day of each week and the cycle’s last', () => {
    const held = markup.elementsIn(RULER.marks({}))
    expect(markup.partsOf(held, 'tm-cycle-notch')).toHaveLength(NETWORK.days + 1)
    expect(markup.partsOf(held, 'tm-cycle-day').map(node => [markup.attributeOf(node, 'text-anchor'), textOf(node)]))
      .toStrictEqual([['start', 'Day 1'], ['middle', 'Day 8'], ['middle', 'Day 15'], ['end', 'Day 21']])
  })

  it('stands each pass on its day, those flying north above the rule and those flying south below', () => {
    expect(NETWORK.flights.map(flight => RULER.pin(flight)))
      .toStrictEqual(NETWORK.flights.map(flight => [RULER.x(flight.day), SPEC[flight.way]]))
  })

  it('sets a number further out where its pin stands close to the last one on its side', () => {
    const close = SECOND.day - FIRST.day
    const tight = new Ruler(NETWORK, SPEC.close / 2 * NETWORK.length / close + 2 * SPEC.inset)
    const loose = new Ruler(NETWORK, SPEC.close * 2 * NETWORK.length / close + 2 * SPEC.inset)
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
  it('lights every pin alike while nothing moves, with no cursor', () => {
    const drawn = RULER.marks({})
    expect(new Set([...pins(drawn).values()].map(pin => pin.lit))).toStrictEqual(new Set([SPEC.lit.rest]))
    expect(drawn).not.toContain('tm-cycle-cursor')
  })

  it('lights the passes covering the place pointed at, and sets every other back', () => {
    const place = NETWORK.most[0]!
    const lit   = pins(RULER.marks({ pointed: place }))
    expect(NETWORK.flights.map(flight => lit.get(String(flight.number))!.lit))
      .toStrictEqual(NETWORK.flights.map(flight => [SPEC.lit.waiting, 1][Number(flight.covers.includes(place.station))]!))
  })

  it('runs the cursor to the clock’s day, lighting a pass as it flies and bursting a ring from its pin', () => {
    const cycle = new Cycle(NETWORK, FIRST.day + SPEC.burst.days + 0.1)
    const held  = markup.elementsIn(RULER.marks({ cycle }))
    const lit   = pins(RULER.marks({ cycle }))
    const [cursor] = markup.partsOf(held, 'tm-cycle-cursor')
    expect(markup.attributeOf(cursor!, 'd')).toContain(`M${RULER.x(cycle.time).toFixed(1)}`)
    expect(markup.partsOf(held, 'tm-cycle-burst')).toHaveLength(1)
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
    expect(RULER.marks({ cycle: Cycle.closing(NETWORK) })).not.toContain('tm-cycle-burst')
  })
})

describe('the ruler’s playhead', () => {
  it.each(PLAYED)('marks the clock’s day with the %s', (_, playhead, lane) => {
    const flies = Number(lane > 0)
    expect(playing(playhead))
      .toStrictEqual({ 'tm-cycle-craft': flies, 'tm-cycle-cursor': 1 - flies, 'tm-cycle-wash': 2 * flies })
  })

  it('marks the day with the bar on the ruler the widget ships', () => {
    const held = markup.elementsIn(RULER.marks({ cycle: FLYING }))
    expect(['tm-cycle-cursor', 'tm-cycle-craft'].map(tag => markup.partsOf(held, tag).length))
      .toStrictEqual([1, 0])
  })

  it.each(PLAYED)('draws no %s while nothing moves', (_, playhead) => {
    expect(headed(playhead).marks({})).not.toMatch(/tm-cycle-(cursor|craft)/u)
  })
})

describe('where the ruler’s playhead flies', () => {
  it.each(PLAYED)('lowers the %s’s pins beneath any lane its craft flies', (_, head, lane, __, opening) => {
    const ruler = headed(head)
    expect([ruler.box[3], ruler.pin(FIRST)[1], ruler.marks({}).startsWith(opening)])
      .toStrictEqual([SPEC.height + lane, SPEC[FIRST.way] + lane, true])
  })

  it.each(PLAYED)('runs the %s’s days in from each end, keeping a craft inside', (_, playhead, __, inset) => {
    expect([headed(playhead).x(0), headed(playhead).x(NETWORK.length)]).toStrictEqual([inset, 640 - inset])
  })

  it('flies the craft at the clock’s day, over the ruler in the middle of its lane', () => {
    const ruler = headed(PLAYHEADS.unrolled)
    const at    = Number(ruler.x(FLYING.time).toFixed(1))
    expect(crafted(ruler)).toStrictEqual([at, -CRAFT.lane / 2, CRAFT.scale])
  })
})

describe('the way each pass flies on the ruler', () => {
  it('names each pass’s way beside its pin and burst, and the flying pass’s way beside the craft', () => {
    const held  = markup.elementsIn(headed(PLAYHEADS.unrolled).marks({ cycle: FLYING }))
    const ways  = held.filter(({ node }) => markup.attributeOf(node, 'data-pass'))
      .map(({ node }) => markup.attributeOf(node, 'class'))
    const burst = markup.partOf(held, 'tm-cycle-burst')
    const head  = held[0]!.node.children.at(-1) as typeof burst
    expect([ways, markup.attributeOf(burst, 'class'), markup.attributeOf(head, 'class')]).toStrictEqual([
      NETWORK.flights.map(flight => `tm-cycle-${flight.way}`),
      `tm-cycle-burst tm-cycle-${FIRST.way}`,
      `tm-cycle-${FLYING.flying.way}`
    ])
  })
})
