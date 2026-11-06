import { describe, expect, it } from 'vitest'

import { of }         from '../../../../lib/shared/drawing/paint.ts'
import { keyMark }    from '../../../../lib/shared/gauges/map/pins.ts'
import * as gauges    from '../../../../lib/shared/gauges/map/stations.ts'
import * as markup    from '../../../common/harness/markup.ts'
import { staticData } from '../../../common/sandbox/built.ts'

const shape = (mark: gauges.Mark): string => markup.elementsIn(keyMark(mark))
  .map(({ node }) => [
    markup.attributeOf(node, 'd'), markup.attributeOf(node, 'r'), markup.classesOf(node).includes(of('turned'))
  ].join(''))
  .join(' ')

describe('the glyph the key draws for each mark', () => {
  it('draws the key its removed mark the same way the map draws the gauge', () => {
    expect(keyMark('retired')).toContain('data-retired=""')
    expect(keyMark('anchor')).not.toContain('data-retired')
  })

  it('reaches the palette, its roles, and the stations alone, never the coastline, so the glyph loads without the map', () => {
    expect(staticData('lib/shared/gauges/map/pins.ts')).toStrictEqual(['palette.json', 'roles.json', 'stations.json'])
  })

  it('gives every mark the key names a shape of its own, so the three read apart', () => {
    expect(new Set(gauges.KEY.map(one => shape(one.mark))).size).toBe(gauges.KEY.length)
  })
})
