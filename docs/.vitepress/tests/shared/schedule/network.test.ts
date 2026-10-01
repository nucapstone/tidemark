import { describe, expect, it } from 'vitest'

import { of }        from '../../../lib/shared/drawing/paint.ts'
import { markAt }    from '../../../lib/shared/gauges/coast.ts'
import * as network  from '../../../lib/shared/schedule/network.ts'
import { PLATE }     from '../../../lib/shared/schedule/ring.ts'
import * as schedule from '../../../lib/shared/schedule/schedule.ts'
import * as svg      from '../../../lib/shared/svg.ts'
import * as markup   from '../../common/markup.ts'

const RESTING = network.networkAtRest()
/**
 * Where the land lies among the parts the resting frame draws, after the sea
 * and every band and ahead of every place.
 */
const LAND    = RESTING.marks.length - schedule.PLACES.length - 1

/**
 * The class a part takes first.
 */
const classOf = (mark: string): string => markup.classesOf(markup.elementsIn(mark)[0]!.node)[0]!

describe('the whole network at rest', () => {
  it('draws on the ring map’s plate, under the words a reader hears for the view', () => {
    expect([RESTING.box, RESTING.label])
      .toStrictEqual([[0, 0, PLATE.width, PLATE.height], network.NETWORK_SAID])
  })

  it('lays the sea, then every half swath, then the land over them, then every place on the shore', () => {
    expect(RESTING.marks.map(classOf)).toStrictEqual([
      of('sea'), ...Array.from({ length: schedule.SWATHS.length }, () => of('half')), of('paper'),
      ...Array.from({ length: schedule.PLACES.length }, () => 'tm-pin')
    ])
  })

  it('sets each half swath’s outline on the plate point by point', () => {
    const [longitude, latitude] = schedule.SWATHS[0]![0]!
    expect(markup.attributeOf(markup.elementsIn(RESTING.marks[1]!)[0]!.node, 'd'))
      .toMatch(new RegExp(`^M${svg.xy(PLATE.place({ latitude, longitude }))} L`, 'u'))
  })

  it('marks every place as the gauge map marks it, where it stands', () => {
    expect(RESTING.marks.slice(LAND + 1))
      .toStrictEqual(schedule.PLACES.map(place => markAt(place.kind, PLATE.place(place))))
  })
})

describe('the network on the site', () => {
  it('lays the same parts on the water and the land the site names', () => {
    const site = network.networkAtRest({ land: 'land', sea: 'sea' })
    expect([classOf(site.marks[0]!), classOf(site.marks[LAND]!)]).toStrictEqual(['sea', 'land'])
    expect(site.marks.toSpliced(LAND, 1).slice(1)).toStrictEqual(RESTING.marks.toSpliced(LAND, 1).slice(1))
  })
})

describe('the network beside the places', () => {
  it('goes under a key no place takes', () => {
    expect(schedule.PLACES.map(place => place.station)).not.toContain(network.NETWORK)
  })

  it('keys a half swath with two of the bands the map draws, overlapping', () => {
    expect(markup.partsOf(markup.elementsIn(network.bandMark()), of('half'))).toHaveLength(2)
  })
})
