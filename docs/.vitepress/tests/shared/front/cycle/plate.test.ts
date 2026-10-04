import { describe, expect, it } from 'vitest'

import { Plate }                             from '../../../../lib/shared/front/cycle/plate.ts'
import { SETTLING }                          from '../../../../lib/shared/front/cycle/schemas.ts'
import * as schedule                         from '../../../../lib/shared/schedule/schedule.ts'
import { type Point, distance }              from '../../../../lib/shared/svg.ts'
import { attributeOf, carrying, elementsIn } from '../../../common/markup.ts'

const PLATE                                  = new Plate(schedule.PLACES)
const NAMES                                  = { edge: 'an-edge', fade: 'a-fade', shore: 'a-shore' }
const { height, pad, reach, tall, thin, width } = SETTLING.plate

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

  it('keeps no point nearer the last one kept than a pixel at any width, and no ring of fewer than three', () => {
    const shore = rings(PLATE.shore)
    expect(shore.every(ring => ring.length >= 3)).toBe(true)
    // The outline is written to a tenth, so two points kept apart can round a tenth nearer.
    expect(shore.every(ring => ring.slice(1).every((point, at) => distance(point, ring[at]!) >= thin - 0.15)))
      .toBe(true)
  })
})

describe('what a drawing of the plate defines and lays', () => {
  const defined = elementsIn(PLATE.defined(NAMES, { height: 480, top: -40 }))
  const coast   = elementsIn(PLATE.coast(NAMES))

  it('traces the shore once, under the id the drawing gives it', () => {
    expect(attributeOf(carrying(defined, 'id', NAMES.shore).node, 'd')).toBe(PLATE.shore)
  })

  it('fades the land toward the edges of the part of the plate the drawing shows', () => {
    const fade = carrying(defined, 'fill', `url(#${NAMES.edge})`)
    expect(['y', 'height'].map(name => attributeOf(fade.node, name))).toStrictEqual(['-40', '480'])
    expect(attributeOf(fade.above.at(-1)!, 'id')).toBe(NAMES.fade)
    expect(carrying(defined, 'id', NAMES.edge).node.tag).toBe('radialGradient')
  })

  it('tints the land under the fade beneath the shore’s pen line, both drawn from the one trace', () => {
    const uses = coast.filter(({ node }) => node.tag === 'use')
    expect(uses.map(({ node }) => [attributeOf(node, 'class'), attributeOf(node, 'href')]))
      .toStrictEqual([['tr-land-wash', `#${NAMES.shore}`], ['tr-coast', `#${NAMES.shore}`]])
    expect(attributeOf(carrying(coast, 'mask', `url(#${NAMES.fade})`).node, 'mask')).toBe(`url(#${NAMES.fade})`)
  })
})
