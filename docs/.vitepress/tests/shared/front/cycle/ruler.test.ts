import { describe, expect, it } from 'vitest'

import { Cycle }    from '../../../../lib/shared/front/cycle/cycle.ts'
import { Network }  from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }    from '../../../../lib/shared/front/cycle/ruler.ts'
import * as schemas from '../../../../lib/shared/front/cycle/schemas.ts'
import * as markup  from '../../../common/harness/markup.ts'

const NETWORK = new Network()
const RULER   = new Ruler(NETWORK, 640)
const SPEC    = schemas.SETTLING.ruler
const CRAFT   = SPEC.craft
/**
 * A moment midway between the first pass flying and its burst fading.
 */
const FLYING  = new Cycle(NETWORK, NETWORK.flights[0]!.day + SPEC.burst.days / 2)
const [FIRST, SECOND] = NETWORK.flights as [Network['flights'][number], Network['flights'][number]]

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
const headed = (playhead: schemas.Playhead): Ruler => new Ruler(NETWORK, 640, schemas.headed(playhead).ruler)

/**
 * How many of each playhead's marks the ruler draws at the moment `FLYING`,
 * by the class each carries.
 */
const playing = (playhead: schemas.Playhead): Record<string, number> => {
  const held = markup.elementsIn(headed(playhead).marks({ cycle: FLYING }))
  const tags = ['tm-cycle-cursor', 'tm-cycle-craft', 'tm-cycle-nadir', 'tm-cycle-wash', 'tm-cycle-trail']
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

  it('bursts no ring on the opening lap, whose passes flew before the page drew them', () => {
    expect(RULER.marks({ cycle: Cycle.closing(NETWORK) })).not.toContain('tm-cycle-burst')
  })
})

describe('the ruler’s playhead', () => {
  it.each([
    ['bar', { cursor: 1, craft: 0, nadir: 0, wash: 0, trail: 0 }],
    ['nadir', { cursor: 1, craft: 1, nadir: 1, wash: 0, trail: 0 }],
    ['swaths', { cursor: 0, craft: 1, nadir: 0, wash: 2, trail: 0 }],
    ['trail', { cursor: 0, craft: 1, nadir: 0, wash: 0, trail: CRAFT.steps }]
  ] as const)('marks the clock’s day with the %s', (playhead, counts) => {
    expect(playing(playhead)).toStrictEqual(Object.fromEntries(Object.entries(counts).map(([tag, count]) =>
      [`tm-cycle-${tag}`, count])))
  })

  it('marks the day with the bar on the ruler the widget ships', () => {
    const held = markup.elementsIn(RULER.marks({ cycle: FLYING }))
    expect(['tm-cycle-cursor', 'tm-cycle-craft'].map(tag => markup.partsOf(held, tag).length))
      .toStrictEqual([1, 0])
  })

  it.each(Object.keys(schemas.PLAYHEADS))('draws no %s while nothing moves', playhead => {
    expect(headed(playhead as schemas.Playhead).marks({})).not.toMatch(/tm-cycle-(cursor|craft|trail)/u)
  })
})

describe('where the ruler’s playhead flies', () => {
  it.each([
    ['bar', 0, '<path'],
    ['nadir', CRAFT.lane, `<g class="tm-cycle-aloft" transform="translate(0 ${CRAFT.lane})">`],
    ['swaths', CRAFT.lane, `<g class="tm-cycle-aloft" transform="translate(0 ${CRAFT.lane})">`],
    ['trail', 0, '<path']
  ] as const)('lowers the %s’s pins %i beneath the lane its craft flies in', (playhead, lane, opening) => {
    const ruler = headed(playhead)
    expect([ruler.box[3], ruler.pin(FIRST)[1], ruler.marks({}).startsWith(opening)])
      .toStrictEqual([SPEC.height + lane, SPEC[FIRST.way] + lane, true])
  })

  it.each([
    ['bar', SPEC.inset],
    ['nadir', CRAFT.inset],
    ['swaths', CRAFT.inset],
    ['trail', CRAFT.inset]
  ] as const)('runs the %s’s days %i in from each end, keeping its craft inside', (playhead, inset) => {
    expect([headed(playhead).x(0), headed(playhead).x(NETWORK.length)]).toStrictEqual([inset, 640 - inset])
  })

  it.each([
    ['nadir', -CRAFT.lane / 2, CRAFT.scale],
    ['swaths', -CRAFT.lane / 2, CRAFT.scale],
    ['trail', SPEC.rule - CRAFT.ride, CRAFT.small]
  ] as const)('flies the %s’s craft at the clock’s day, over or on the rule', (playhead, y, scale) => {
    const ruler = headed(playhead)
    expect(crafted(ruler)).toStrictEqual([Number(ruler.x(FLYING.time).toFixed(1)), y, scale])
  })
})

describe('the trail behind the craft', () => {
  it('lights the days the craft has flown behind it, each step wider nearer the craft', () => {
    const ruler     = headed('trail')
    const late      = new Cycle(NETWORK, CRAFT.trail * 2)
    const steps     = markup.partsOf(markup.elementsIn(ruler.marks({ cycle: late })), 'tm-cycle-trail')
    const widths    = steps.map(step => Number(markup.attributeOf(step, 'stroke-width')))
    const [from]    = markup.numbersOf(markup.attributeOf(steps[0]!, 'd'))
    const ascending = widths.toSorted((one, other) => one - other)
    expect([widths, new Set(widths).size, widths.at(-1), from])
      .toStrictEqual([ascending, CRAFT.steps, CRAFT.wake, Number(ruler.x(late.time - CRAFT.trail).toFixed(1))])
  })

  it('starts the trail on the cycle’s first day early in a lap', () => {
    const ruler  = headed('trail')
    const early  = markup.elementsIn(ruler.marks({ cycle: new Cycle(NETWORK, 0.5) }))
    const [step] = markup.partsOf(early, 'tm-cycle-trail')
    expect(markup.numbersOf(markup.attributeOf(step!, 'd'))[0]).toBe(Number(ruler.x(0).toFixed(1)))
  })
})
