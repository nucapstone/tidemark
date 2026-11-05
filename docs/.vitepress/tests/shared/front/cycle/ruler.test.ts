import { describe, expect, it } from 'vitest'

import { Cycle }    from '../../../../lib/shared/front/cycle/cycle.ts'
import { Network }  from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }    from '../../../../lib/shared/front/cycle/ruler.ts'
import { SETTLING } from '../../../../lib/shared/front/cycle/schemas.ts'
import * as markup  from '../../../common/harness/markup.ts'

const NETWORK = new Network()
const RULER   = new Ruler(NETWORK, 640)
const SPEC    = SETTLING.ruler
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
const pins = (drawn: string): Map<string, { lit: number, y: number }> => new Map(
  markup.elementsIn(drawn).filter(({ node }) => markup.attributeOf(node, 'data-pass')).map(({ node }) => {
    const pin = node.children.find(child => 'tag' in child && child.tag === 'circle')! as typeof node
    return [markup.attributeOf(node, 'data-pass')!, {
      lit : shareOf(markup.attributeOf(pin, 'fill-opacity')!),
      y   : Number(markup.attributeOf(pin, 'cy'))
    }]
  }))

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
  it('runs the cycle between its insets, never narrower than its least width', () => {
    expect([RULER.x(0), RULER.x(NETWORK.length)]).toStrictEqual([SPEC.inset, 640 - SPEC.inset])
    const narrow = new Ruler(NETWORK, 100)
    expect([narrow.width, narrow.box]).toStrictEqual([SPEC.least, [0, 0, SPEC.least, SPEC.height]])
  })

  it('ticks every day and names the first day of each week and the cycle’s last', () => {
    const held = markup.elementsIn(RULER.marks({}))
    expect(markup.partsOf(held, 'tr-cycle-notch')).toHaveLength(NETWORK.days + 1)
    expect(markup.partsOf(held, 'tr-cycle-day').map(node => [markup.attributeOf(node, 'text-anchor'), textOf(node)]))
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
  it.each([
    { moment: {},                            standing: 'at rest' },
    { moment: { pointed: NETWORK.most[0]! }, standing: 'with a place pointed at' }
  ])('stands its stems, pins, and numbers on declared opacities $standing', ({ moment }) => {
    const written = markup.elementsIn(RULER.marks(moment)).flatMap(({ node }) =>
      node.props.filter(prop => prop.name.endsWith('opacity')).map(prop => markup.attributeOf(node, prop.name)!))
    expect(written.length).toBeGreaterThan(0)
    expect(written.filter(one => !one.startsWith('var(--tm-opacity-'))).toStrictEqual([])
  })

  it('lights every pin alike while nothing moves, with no cursor', () => {
    const drawn = RULER.marks({})
    expect(new Set([...pins(drawn).values()].map(pin => pin.lit))).toStrictEqual(new Set([SPEC.lit.rest]))
    expect(drawn).not.toContain('tr-cycle-cursor')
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
    const [cursor] = markup.partsOf(held, 'tr-cycle-cursor')
    expect(markup.attributeOf(cursor!, 'd')).toContain(`M${RULER.x(cycle.time).toFixed(1)}`)
    expect(markup.partsOf(held, 'tr-cycle-burst')).toHaveLength(1)
    expect(lit.get(String(SECOND.number))!.lit).toBeGreaterThan(lit.get(String(FIRST.number))!.lit)
    expect(lit.get(String(NETWORK.flights.at(-1)!.number))!.lit).toBe(SPEC.lit.waiting)
  })

  it('bursts no ring on the opening lap, whose passes flew before the page drew them', () => {
    expect(RULER.marks({ cycle: Cycle.closing(NETWORK) })).not.toContain('tr-cycle-burst')
  })
})
