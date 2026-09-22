import { geoContains, geoDistance } from 'd3-geo'
import { describe, expect, it }     from 'vitest'

import { COASTLINE, coastChart, keyMark, mapping }                 from '../../lib/shared/coast.ts'
import { CHART }                                                   from '../../lib/shared/schemas.ts'
import { KEY, type Mark, STATIONS, type Station, sites }           from '../../lib/shared/stations.ts'
import { distance }                                                from '../../lib/shared/svg.ts'
import { type Held, attributeOf, carrying, classesOf, elementsIn } from '../common/markup.ts'

const { place, trace } = mapping()
const drawing          = coastChart()
const DRAWN            = elementsIn(drawing)
const EARTH            = 6371

const at = (station: Pick<Station, 'latitude' | 'longitude'>): [number, number] =>
  place(station) as [number, number]

const spot = (station: Pick<Station, 'latitude' | 'longitude'>): [number, number] =>
  [station.longitude, station.latitude]

const apart = (one: Station, other: Station): number =>
  EARTH * geoDistance(spot(one), spot(other))

const far = (one: Station, other: Station): number =>
  distance(at(one), at(other))

const within = (station: Pick<Station, 'latitude' | 'longitude'>): boolean =>
  geoContains({
    coordinates : COASTLINE.map(ring => [ring]) as [number, number][][][],
    type        : 'MultiPolygon'
  }, spot(station))

describe('the catalog the map reads', () => {
  it('carries every gauge the package ships', () => {
    expect(STATIONS.length).toBeGreaterThan(20)
  })

  it.each(STATIONS.slice(0, 4))('$name is placed on the Maine coast', station => {
    expect(station.latitude).toBeGreaterThan(42)
    expect(station.latitude).toBeLessThan(46)
    expect(station.longitude).toBeGreaterThan(-72)
    expect(station.longitude).toBeLessThan(-66)
  })

  it('names an operator and a position for every gauge', () => {
    const unnamed = STATIONS.filter(one => [one.operator, one.name].some(said => !said))
    expect(unnamed).toStrictEqual([])
  })

  it('holds some gauges as anchors and leaves the rest to be placed', () => {
    const anchors = STATIONS.filter(one => one.anchor)
    expect(anchors.length).toBeGreaterThan(0)
    expect(anchors.length).toBeLessThan(STATIONS.length)
  })
})

describe('projecting the coast', () => {
  it('keeps every gauge inside the plate it is drawn on', () => {
    const strays = STATIONS.filter(station => {
      const [x, y] = at(station)
      return [x >= 0, x <= CHART.width, y >= 0, y <= CHART.height].includes(false)
    })
    expect(strays.map(one => one.name)).toStrictEqual([])
  })

  it('puts a gauge further north higher up the plate', () => {
    const ordered = STATIONS.toSorted((one, other) => other.latitude - one.latitude)
    expect(at(ordered[0]!)[1]).toBeLessThan(at(ordered.at(-1)!)[1])
  })

  it('puts a gauge further east further to the right', () => {
    const ordered = STATIONS.toSorted((one, other) => one.longitude - other.longitude)
    expect(at(ordered[0]!)[0]).toBeLessThan(at(ordered.at(-1)!)[0])
  })

  // No flat map of a curved surface holds scale exactly, so the bound is what this coast
  // costs rather than zero. A map that ignored the convergence of the meridians would
  // stretch the coast east to west and be out by far more than this.
  it('holds one scale to within a few parts in a hundred, wherever on the coast it is read', () => {
    const pairs = STATIONS.flatMap((one, index) =>
      STATIONS.slice(index + 1).map(other => ({ ground: apart(one, other), plate: far(one, other) })))
    const scales = pairs.filter(pair => pair.ground > 5).map(pair => pair.plate / pair.ground)
    const spread = (Math.max(...scales) - Math.min(...scales)) / Math.min(...scales)
    expect(spread).toBeLessThan(0.03)
  })

  // A conformal map keeps every angle, which is what makes the shape of the coast true.
  it('keeps the bearing between two gauges as it is on the ground', () => {
    const [one, other] = [STATIONS[0]!, STATIONS.at(-1)!]
    const ground = Math.atan2(
      (other.longitude - one.longitude) * Math.cos((one.latitude + other.latitude) * Math.PI / 360),
      other.latitude - one.latitude
    )
    const plate = Math.atan2(at(other)[0] - at(one)[0], at(one)[1] - at(other)[1])
    expect(Math.abs(ground - plate)).toBeLessThan(0.01)
  })
})

describe('the map', () => {

  it('draws one pin for every place a gauge stands rather than one for every gauge', () => {
    expect([...drawing.matchAll(/data-station="/gu)]).toHaveLength(sites().length)
    expect(sites().length).toBeLessThan(STATIONS.length)
  })

  it('draws no hole in itself', () => {
    expect(drawing).not.toMatch(/NaN|undefined|null/u)
  })

  it('sets an anchor apart from a gauge still to be placed', () => {
    expect(drawing).toContain('tr-anchor')
    expect(drawing).toContain('tr-target')
  })

  it('says how many gauges it holds, for a reader who cannot see it', () => {
    expect(drawing).toContain(`${STATIONS.length} of them`)
  })

})

describe('the shore behind the gauges', () => {

  it('tones the water and leaves the land as paper, the way a chart does', () => {
    expect(drawing.indexOf('tm-coast-sea')).toBeLessThan(drawing.indexOf('tm-coast-land'))
    expect(drawing).toContain('tr-ground')
  })

  it('holds the shore inside the plate, so the state never spills past the paper', () => {
    expect(drawing).toContain('clip-path="url(#tm-coast-plate)"')
  })

  it('traces the shore through the same projection that places the gauges', () => {
    const [first, second] = [COASTLINE[0]![0]!, COASTLINE[0]![1]!]
    const [x, y]          = place({ latitude: first[1]!, longitude: first[0]! })
    const line            = trace({ coordinates: [[...first], [...second]], type: 'LineString' })
    const [, left, top]   = /^M(-?[\d.]+),(-?[\d.]+)/u.exec(line)!
    expect(distance([Number(left), Number(top)], [x, y])).toBeLessThan(0.1)
  })

  it('carries the islands beside the mainland, since the gauges sit among them', () => {
    expect(COASTLINE.length).toBeGreaterThan(50)
    expect(COASTLINE[0]!.length).toBeGreaterThan(1000)
  })

  it('takes the shore from a boundary clipped to it, which puts the water off the land', () => {
    const outside = STATIONS.filter(station => !within(station))
    expect(outside.length).toBeGreaterThan(0)
  })

  it('takes the shape the gauges cover, so they fill the plate rather than a band across it', () => {
    const spots  = STATIONS.map(station => place(station))
    const across = Math.max(...spots.map(([x]) => x)) - Math.min(...spots.map(([x]) => x))
    const down   = Math.max(...spots.map(([, y]) => y)) - Math.min(...spots.map(([, y]) => y))
    expect(across / (CHART.width - 2 * CHART.margin)).toBeGreaterThan(0.9)
    expect(down / (CHART.height - 2 * CHART.margin)).toBeGreaterThan(0.9)
  })
})

const shape = (mark: Mark): string => elementsIn(keyMark(mark))
  .map(one => ['d', 'r', 'transform']
    .map(named => attributeOf(one.node, named))
    .join(''))
  .join(' ')

const pin = (id: string): Held => carrying(DRAWN, 'data-station', id)

const marks = (id: string): string => attributeOf(pin(id).node, 'class')!

const seat = (id: string): [number, number] => {
  const group = pin(id).node
  const found = DRAWN.find(one =>
    one.above.includes(group) && classesOf(one.node).includes('tm-pin-seat'))!

  return ['cx', 'cy'].map(named => Number(attributeOf(found.node, named))) as [number, number]
}

describe('the pins the map draws', () => {
  it('draws two gauges that would cover one another far enough apart to reach each', () => {
    const [ax, ay] = seat('Hohonu_tide_GMRI_Pier_Portland_ME')
    const [bx, by] = seat('NWLON_8418150')
    expect(distance([ax, ay], [bx, by])).toBeGreaterThan(15)
  })

  it('breaks the seat of a gauge the catalog records a removal date for', () => {
    const gone = STATIONS.find(station => station.retired)!
    const held = STATIONS.find(station => !station.retired)!
    expect(marks(gone.station)).toContain('tm-pin-retired')
    expect(marks(held.station)).not.toContain('tm-pin-retired')
  })

  it('draws the key its removed mark the same way the map draws the gauge', () => {
    expect(keyMark('retired')).toContain('tm-pin-retired')
    expect(keyMark('anchor')).not.toContain('tm-pin-retired')
  })

  it('gives every mark the key names a shape of its own, so the three read apart', () => {
    expect(new Set(KEY.map(one => shape(one.mark))).size).toBe(KEY.length)
  })

  it('runs a leader back from a pin it moved to the place that pin stands for', () => {
    expect(drawing).toContain(`class="${'tr-leader'}"`)
  })
})
