import { distance }             from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { GRIDDING, Gridded }                           from '../../../../lib/shared/front/aloft/grid.ts'
import { Ground }                                      from '../../../../lib/shared/front/aloft/ground.ts'
import { Cycle }                                       from '../../../../lib/shared/front/cycle/cycle.ts'
import * as schemas                                    from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NAMES, NETWORK, QUIET, WAYS, passOf } from '../../../common/front/cycle.ts'
import type { Place }                                  from '../../../../lib/shared/schedule/schedule.ts'
import * as markup                                     from '../../../common/harness/markup.ts'

const GRIDDED = new Gridded()
const SPEC    = schemas.headed(GRIDDED)
/**
 * Which way each arrow points up the plate, as the sign of its base's height
 * past its tip.
 */
const POINTS  = { north: 1, south: -1 } as const

/**
 * Whether `point` lies the name's margin inside the plate, clear of the key
 * along its right edge and of every place.
 */
function inside([x, y]: readonly number[]): boolean {
  const inset             = GRIDDING.margin * LAYOUT.unit
  const { height, width } = NETWORK.plate
  const apart             = (place: Place): number => distance(NETWORK.plate.at(place), [x!, y!])
  const clear             = NETWORK.places.every(place => apart(place) > GRIDDING.clear * LAYOUT.unit)
  const right             = width - (GRIDDING.margin + GRIDDING.key) * LAYOUT.unit
  return x! > inset && x! < right && y! > inset && y! < height - inset && clear
}

/**
 * What the grid lays on the plate at `time` days into the cycle.
 */
const drawn = (time: number): string => GRIDDED.swaths({
  cycle   : new Cycle(NETWORK, time, 1, SPEC),
  layout  : LAYOUT,
  network : NETWORK,
  spec    : SPEC
}, NAMES)

describe('the grid over the sea', () => {
  const flight = NETWORK.widest
  const whole  = markup.elementsIn(drawn(flight.day))
  const held   = passOf(drawn(flight.day), flight)

  it('sets a row of points across each half swath, one at each edge and each column between', () => {
    const points = markup.attributeOf(markup.partOf(held, 'tm-cycle-points'), 'd')!.split('M').filter(Boolean)
    expect(points.length % (2 * (GRIDDING.columns + 1))).toBe(0)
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

describe('the pass named in its gap', () => {
  it.each(WAYS)('names the %s pass by its pin’s number beside an arrow the way it flies', (way, flight) => {
    const held      = passOf(drawn(flight.day), flight)
    const named     = markup.partOf(held, 'tm-cycle-named')
    const [number]  = markup.wordsIn(held, named, 'text')
    const arrow     = markup.numbersOf(markup.attributeOf(markup.partOf(held, 'tm-cycle-arrow'), 'd'))
    expect([number, Math.sign(arrow[3]! - arrow[1]!), markup.partOf(held, 'tm-cycle-arrow').tag])
      .toStrictEqual([String(flight.number), POINTS[way], 'path'])
  })

  it.each(WAYS)('names the %s pass at its track’s lowest open point', (_, flight) => {
    const lowest = Math.max(...Ground.of(flight, NETWORK.plate).track.filter(inside).map(([, y]) => y))
    const named  = markup.partOf(passOf(drawn(flight.day), flight), 'tm-cycle-named')
    const [text] = named.children.filter(child => 'tag' in child) as (typeof named)[]
    expect(markup.placed(text!, 'y')).toStrictEqual([Number(lowest.toFixed(1))])
  })

  it('names no pass whose track runs nowhere the margin inside the plate and clear of every place', () => {
    const outside = NETWORK.flights.filter(flight => !Ground.of(flight, NETWORK.plate).track.some(inside))
    const named   = outside.flatMap(one => markup.partsOf(passOf(drawn(one.day), one), 'tm-cycle-named'))
    expect([outside.length > 0, named]).toStrictEqual([true, []])
  })

  it('draws nothing over the widget, so the fan gives way to the names', () => {
    expect(GRIDDED.tied()).toBe('')
  })
})
