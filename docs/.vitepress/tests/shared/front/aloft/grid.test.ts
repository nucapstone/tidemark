import { distance, trail }      from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import * as grid       from '../../../../lib/shared/front/aloft/grid.ts'
import { Ground }      from '../../../../lib/shared/front/aloft/ground.ts'
import { PLAYHEADS }   from '../../../../lib/shared/front/aloft/playheads.ts'
import type { Flight } from '../../../../lib/shared/front/cycle/flight.ts'
import * as schemas    from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NAMES, NETWORK, QUIET, WAYS, flownAt, passOf } from '../../../common/front/cycle.ts'
import * as markup     from '../../../common/harness/markup.ts'

const { swell: SWELL, swept: SWEPT, wake: WAKE } = PLAYHEADS
const { lead, spread }                           = schemas.SETTLING.fan
const WIDEST                                     = NETWORK.widest
/**
 * Which way each arrow points up the plate, as the sign of its base's height
 * past its tip.
 */
const POINTS = { north: 1, south: -1 } as const
/**
 * How many names each way's pass carries a tenth of the way through its sweep
 * and nine tenths, a pass flying north reaching its lowest point first.
 */
const NAMED  = { north: [1, 0], south: [0, 1] } as const

/**
 * Whether `point` lies the name's margin inside the plate, clear of the key
 * along its right edge and of every place.
 */
function inside([x, y]: readonly number[]): boolean {
  const inset             = grid.GRIDDING.margin * LAYOUT.unit
  const { height, width } = NETWORK.plate
  const clear             = NETWORK.places
    .every(place => distance(NETWORK.plate.at(place), [x!, y!]) > grid.GRIDDING.clear * LAYOUT.unit)
  const right             = width - (grid.GRIDDING.margin + grid.GRIDDING.key) * LAYOUT.unit
  return x! > inset && x! < right && y! > inset && y! < height - inset && clear
}

/**
 * What `take` lays on the plate at `time` days into the cycle, on lap `lap`.
 */
const drawn = (time: number, take: grid.Gridded = SWEPT, lap = 1): string =>
  flownAt(time, take, lap).swaths(NAMES)

/**
 * When `flight`'s sweep stands `share` of the way through, from its lines
 * setting off to its last ring landing.
 */
const sweeping = (flight: Flight, share: number): number => flight.day - lead + share * (lead + spread)

/**
 * Each row of points `take` lays for the widest pass `share` of the way
 * through its sweep, as the width it draws its points at and their ink.
 */
const bands = (share: number, take: grid.Gridded): (string | undefined)[][] =>
  markup.partsOf(passOf(drawn(sweeping(WIDEST, share), take), WIDEST), 'tm-cycle-points')
    .map(band => ['stroke-width', 'opacity'].map(named => markup.attributeOf(band, named)))

describe('the grid over the sea', () => {
  const whole = markup.elementsIn(drawn(WIDEST.day))
  const held  = passOf(drawn(WIDEST.day), WIDEST)

  it.each(Object.entries(PLAYHEADS))(
    'sets the %s’s rows across each half swath, a point at each edge and each column between',
    (_, take) => {
      const points = markup.partsOf(passOf(drawn(sweeping(WIDEST, 0.5), take), WIDEST), 'tm-cycle-points')
        .map(band => markup.attributeOf(band, 'd')!.split('M').filter(Boolean).length)
      expect(points.filter(count => count % (2 * (grid.GRIDDING.columns + 1)) !== 0)).toStrictEqual([])
    })

  it('lays the land over the grid and its rims through a mask named for the drawing’s shore', () => {
    const [mask, cover] = ['mask', 'use'].map(tag => whole.find(({ node }) => node.tag === tag)!)
    const under         = whole.find(({ node }) => markup.attributeOf(node, 'mask'))!
    const read          = [[mask!, 'id'], [cover!, 'href'], [under, 'mask']] as const
    expect(read.map(([part, named]) => markup.attributeOf(part.node, named)))
      .toStrictEqual([`${NAMES.shore}-sea`, `#${NAMES.shore}`, `url(#${NAMES.shore}-sea)`])
  })

  it('leaves the dashed track in the gap clear of the mask, so it runs over land and sea alike', () => {
    const track = held.find(({ node }) => markup.classesOf(node).includes('tr-track'))!
    expect(track.above.some(node => markup.attributeOf(node, 'mask'))).toBe(false)
  })

  it('draws nothing in the quiet stretch between passes, not even the mask', () => {
    expect(drawn(QUIET)).toBe('')
  })
})

describe('the stretch a pass’s sweep lights', () => {
  const ground         = Ground.of(WIDEST, NETWORK.plate)
  const [enter, leave] = ground.shown(LAYOUT.shown)
  const length         = leave - enter

  it.each([
    ['its front halfway across the part shown', 0.25, 0, 0.5],
    ['the whole part shown, its front at the far edge', 0.5, 0, 1],
    ['the far half, its back halfway across', 0.75, 0.5, 1]
  ])('lights %s', (_, share, from, to) => {
    const track = markup.partOf(passOf(drawn(sweeping(WIDEST, share)), WIDEST), 'tr-track')
    expect(markup.attributeOf(track, 'd'))
      .toBe(trail(ground.tracked(enter + from * length, enter + to * length)))
  })

  it.each([
    ['as its lines set off', 0],
    ['once its last ring has landed', 1.01]
  ])('lights nothing %s', (_, share) => {
    expect(passOf(drawn(sweeping(WIDEST, share)), WIDEST)).toStrictEqual([])
  })

  it('runs the wake’s stretch back only as far as its back-most row lit at the least', () => {
    const front = enter + 1.5 * length
    const lit   = ground.steps(enter + 0.5 * length, leave, ground.width / grid.GRIDDING.columns)
      .find(at => WAKE.glow((front - at) / length).ink >= grid.GRIDDING.least)!
    const track = markup.partOf(passOf(drawn(sweeping(WIDEST, 0.75), WAKE), WIDEST), 'tr-track')
    expect(markup.attributeOf(track, 'd')).toBe(trail(ground.tracked(lit, leave)))
  })

  it('lights the cycle’s last pass on into the next lap while its sweep runs past the lap’s end', () => {
    const last = NETWORK.flights.at(-1)!
    const time = sweeping(last, 0.98) - NETWORK.length
    expect([time > 0, passOf(drawn(time, SWEPT, 2), last).length > 0]).toStrictEqual([true, true])
  })

  it('lights nothing on the opening lap, whose rings the page drew settled', () => {
    expect(drawn(WIDEST.day, SWEPT, 0)).toBe('')
  })
})

describe('how a take lights the grid’s points', () => {
  it.each([
    ['swept', 0, { ink: 1, size: 1 }],
    ['swept', 1, { ink: 1, size: 1 }],
    ['wake', 0, { ink: 1, size: 1 }],
    ['wake', 0.5, { ink: 0.5, size: 1 }],
    ['wake', 1, { ink: 0, size: 1 }],
    ['swell', 0, { ink: 1, size: 1 + grid.GLOWS.swell.swell }],
    ['swell', grid.GLOWS.swell.settle / 2, { ink: 1, size: 1 + grid.GLOWS.swell.swell / 2 }],
    ['swell', grid.GLOWS.swell.settle, { ink: 1, size: 1 }]
  ] as const)('lights the %s’s row %f of the way back from the front as %o', (name, depth, glow) => {
    expect(PLAYHEADS[name].glow(depth)).toStrictEqual(glow)
  })

  it('steps each row’s ink and size by the grid’s levels', () => {
    const { ink, size } = SWELL.glow(0.03)
    expect([ink, size].map(share => share * grid.GRIDDING.levels % 1)).toStrictEqual([0, 0])
  })

  it('lights every point of the swept grid alike, at the points’ own size', () => {
    expect(bands(0.5, SWEPT)).toStrictEqual([[String(grid.GRIDDING.point), undefined]])
  })

  it('fades the wake behind its front, leaving out every row lit at less than the least', () => {
    const inks   = bands(0.5, WAKE).map(([, ink]) => ink)
    const behind = inks.slice(0, -1).map(Number)
    expect([inks.at(-1), behind[0]! >= grid.GRIDDING.least, behind.toSorted((one, other) => one - other)])
      .toStrictEqual([undefined, true, behind])
  })

  it('swells the rows the front reaches, settling back to the points’ own size behind it', () => {
    const widths = bands(0.25, SWELL).map(([width]) => Number(width))
    expect([widths.at(-1), widths[0]])
      .toStrictEqual([grid.GRIDDING.point * (1 + grid.GLOWS.swell.swell), grid.GRIDDING.point])
  })
})

describe('the pass named in its gap', () => {
  it.each(WAYS)('names the %s pass by its pin’s number beside an arrow the way it flies', (way, flight) => {
    const held      = passOf(drawn(sweeping(flight, 0.5)), flight)
    const named     = markup.partOf(held, 'tm-cycle-named')
    const [number]  = markup.wordsIn(held, named, 'text')
    const arrow     = markup.numbersOf(markup.attributeOf(markup.partOf(held, 'tm-cycle-arrow'), 'd'))
    expect([number, Math.sign(arrow[3]! - arrow[1]!), markup.partOf(held, 'tm-cycle-arrow').tag])
      .toStrictEqual([String(flight.number), POINTS[way], 'path'])
  })

  it.each(WAYS)('names the %s pass at its track’s lowest open point', (_, flight) => {
    const lowest = Math.max(...Ground.of(flight, NETWORK.plate).track.filter(inside).map(([, y]) => y))
    const named  = markup.partOf(passOf(drawn(sweeping(flight, 0.5)), flight), 'tm-cycle-named')
    const [text] = named.children.filter(child => 'tag' in child) as (typeof named)[]
    expect(markup.placed(text!, 'y')).toStrictEqual([Number(lowest.toFixed(1))])
  })

  it('names no pass whose track runs nowhere the margin inside the plate and clear of every place', () => {
    const outside = NETWORK.flights.filter(flight => !Ground.of(flight, NETWORK.plate).track.some(inside))
    const named   = outside
      .flatMap(one => markup.partsOf(passOf(drawn(sweeping(one, 0.5)), one), 'tm-cycle-named'))
    expect([outside.length > 0, named]).toStrictEqual([true, []])
  })

  it.each(WAYS)('names the %s pass only while its lit stretch reaches the name’s point', (way, flight) => {
    const [early, late] = [0.1, 0.9].map(share =>
      markup.partsOf(passOf(drawn(sweeping(flight, share)), flight), 'tm-cycle-named').length)
    expect([early, late]).toStrictEqual([...NAMED[way]])
  })

  it('names only the pass flying, leaving the pass before it unnamed while its sweep runs on', () => {
    const { flights } = NETWORK
    const index       = flights.slice(0, -1)
      .findIndex((flight, at) => flights[at + 1]!.day - lead < sweeping(flight, 1))
    const held        = passOf(drawn(flights[index + 1]!.day - lead), flights[index]!)
    expect([held.length > 0, markup.partsOf(held, 'tm-cycle-named')]).toStrictEqual([true, []])
  })
})
