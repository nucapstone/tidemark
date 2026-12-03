import { type Point, distance, range } from '@tidemark/kit/drawing'
import { geoInterpolate }              from 'd3-geo'
import { describe, expect, it }        from 'vitest'

import { Plate }     from '../../../../../docs/.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING }  from '../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import { COASTLINE } from '../../../../../docs/.vitepress/lib/shared/gauges/map/coast.ts'
import * as schedule from '../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import * as markup   from '../../../common/harness/markup.ts'

const PLATE = new Plate(schedule.PLACES)
const NAMES = {
  clip  : 'a-clip',
  edge  : 'an-edge',
  fade  : 'a-fade',
  shore : 'a-shore'
}
const { height, pad, reach, tall, thin, width } = SETTLING.plate
/**
 * The box the coastline is cut to, in degrees.
 */
const CUT = {
  east  : Math.max(...COASTLINE.flat().map(([lon]) => lon)),
  north : Math.max(...COASTLINE.flat().map(([, lat]) => lat)),
  south : Math.min(...COASTLINE.flat().map(([, lat]) => lat)),
  west  : Math.min(...COASTLINE.flat().map(([lon]) => lon))
}

/**
 * Each ring of the shore's outline as the points it runs through.
 */
const rings = (d: string): Point[][] => d.split('M').filter(Boolean).map(ring =>
  ring.replace('Z', '').split('L').map(pair => pair.split(',').map(Number) as unknown as Point))

describe('the plate the cycle is drawn on', () => {
  it('fits every place inside the plate, clear of its edge by the pad and touching it on one side', () => {
    const at     = schedule.PLACES.map(place => PLATE.at(place))
    const across = at.map(([x]) => x)
    const down   = at.map(([, y]) => y)
    const room   = [
      Math.min(...across) - pad, width - pad - Math.max(...across),
      Math.min(...down) - pad, height - pad - Math.max(...down)
    ]
    expect(Math.min(...room)).toBeCloseTo(0)
    expect([PLATE.width, PLATE.height]).toStrictEqual([width, height])
  })

  it('draws the coast on past the plate, as far as the fitting reaches and no further', () => {
    const points = rings(PLATE.shore).flat()
    const across = points.map(([x]) => x)
    const down   = points.map(([, y]) => y)
    expect([Math.min(...across), Math.max(...across) <= width + reach]).toStrictEqual([-reach, true])
    expect([Math.min(...down) < 0, Math.min(...down) >= -tall, Math.max(...down) <= height + tall])
      .toStrictEqual([true, true, true])
  })

  it('keeps no point nearer the last one kept than the thinning gap, and no ring of fewer than three', () => {
    const shore = rings(PLATE.shore)
    expect(shore.filter(ring => !(ring.length >= 3))).toStrictEqual([])
    // The outline is written to a tenth, so two points kept apart can round a tenth nearer.
    expect(shore.flatMap(ring => ring.slice(1).filter((point, at) => distance(point, ring[at]!) < thin - 0.15)))
      .toStrictEqual([])
  })
})

describe('what a drawing of the plate defines and lays', () => {
  const defined = markup.elementsIn(PLATE.defined(NAMES, { height: 480, top: -40 }))
  const coast   = markup.elementsIn(PLATE.coast(NAMES))
  const clip    = markup.carrying(defined, 'id', NAMES.clip).node
  const kept    = defined.find(({ above }) => above.includes(clip))!.node
  const side    = (name: string): number => Number(markup.attributeOf(kept, name))

  it('traces the shore once, under the id the drawing gives it', () => {
    expect(markup.attributeOf(markup.carrying(defined, 'id', NAMES.shore).node, 'd')).toBe(PLATE.shore)
  })

  it('fades the land toward the edges of the part of the plate the drawing shows', () => {
    const fade = markup.carrying(defined, 'fill', `url(#${NAMES.edge})`)
    expect(['y', 'height'].map(name => markup.attributeOf(fade.node, name))).toStrictEqual(['-40', '480'])
    expect(markup.attributeOf(fade.above.at(-1)!, 'id')).toBe(NAMES.fade)
    expect(markup.carrying(defined, 'id', NAMES.edge).node.tag).toBe('radialGradient')
  })

  it('keeps the shore’s pen line a gap inside the box the coastline is cut to, and the fitting’s reach', () => {
    const [, north] = PLATE.at({ latitude: CUT.north, longitude: CUT.west })
    const [, south] = PLATE.at({ latitude: CUT.south, longitude: CUT.west })
    const box       = [-reach + thin, north + thin, width + 2 * (reach - thin), south - north - 2 * thin]
    expect(['x', 'y', 'width', 'height'].map(side)).toStrictEqual(box.map(one => expect.closeTo(one, 1)))
  })

  it('leaves out the box’s north edge, which the plate draws as an arc rising above its corners', () => {
    const arc   = geoInterpolate([CUT.west, CUT.north], [CUT.east, CUT.north])
    const half  = side('width') / 2
    const drawn = range(0, 1, 0.01).map(arc)
      .map(([longitude, latitude]) => PLATE.at({ latitude, longitude }))
      .filter(([x]) => Math.abs(x - side('x') - half) < half)
    expect([drawn.length > 0, drawn.filter(([, y]) => y >= side('y') - thin / 2)]).toStrictEqual([true, []])
  })

  it('tints the land under the fade beneath the shore’s pen line, both drawn from the one trace', () => {
    const uses = coast.filter(({ node }) => node.tag === 'use')
    expect(uses.map(({ node }) => ['class', 'href', 'clip-path'].map(name => markup.attributeOf(node, name))))
      .toStrictEqual([
        ['tr-land-wash', `#${NAMES.shore}`, undefined],
        ['tr-coast', `#${NAMES.shore}`, `url(#${NAMES.clip})`]
      ])
    expect(markup.attributeOf(markup.carrying(coast, 'mask', `url(#${NAMES.fade})`).node, 'mask'))
      .toBe(`url(#${NAMES.fade})`)
  })
})
