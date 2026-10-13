import { geoContains, geoDistance } from 'd3-geo'
import { describe, expect, it }     from 'vitest'

import shipped     from '../../../lib/rendered/stations.json' with { type: 'json' }
import * as coast  from '../../../lib/shared/gauges/coast.ts'
import { of }      from '../../../lib/shared/drawing/paint.ts'
import { CHART }   from '../../../lib/shared/drawing/schemas.ts'
import * as gauges from '../../../lib/shared/gauges/stations.ts'
import * as svg    from '../../../lib/shared/svg.ts'
import * as markup from '../../common/markup.ts'
import { spread }  from '../../common/measure.ts'

const { locate, place, trace } = coast.mapping()
const drawing                  = coast.coastChart()
const DRAWN                    = markup.elementsIn(drawing)
const EARTH                    = 6371
const PINS                     = DRAWN.filter(one => markup.attributeOf(one.node, 'data-station'))

const apart = (one: gauges.Station, other: gauges.Station): number =>
  EARTH * geoDistance(coast.lonLat(one), coast.lonLat(other))

const far = (one: gauges.Station, other: gauges.Station): number =>
  svg.distance(place(one), place(other))

const marks = (id: string): string => markup.attributeOf(pin(id).node, 'class')!

const pin = (id: string): markup.Held => markup.carrying(DRAWN, 'data-station', id)

const seat = (id: string): svg.Point => {
  const [x, y] = markup.placed(markup.partsOf(within(pin(id), 'circle'), 'tm-pin-seat')[0]!, 'cx', 'cy')
  return [x!, y!]
}

const shape = (mark: gauges.Mark): string => markup.elementsIn(coast.keyMark(mark))
  .map(one => ['d', 'r', 'transform']
    .map(named => markup.attributeOf(one.node, named))
    .join(''))
  .join(' ')

const within = (held: markup.Held, tag: string): markup.Held[] =>
  DRAWN.filter(one => one.above.includes(held.node) && one.node.tag === tag)

describe('the catalog the map reads', () => {
  it('carries every gauge the package ships', () => {
    expect(gauges.STATIONS.map(one => one.station)).toStrictEqual(shipped.map(one => one.station))
  })

  it.each(gauges.STATIONS.slice(0, 4))('$name is placed on the Maine coast', station => {
    expect(station.latitude).toBeGreaterThan(42)
    expect(station.latitude).toBeLessThan(46)
    expect(station.longitude).toBeGreaterThan(-72)
    expect(station.longitude).toBeLessThan(-66)
  })

  it('names an operator and a position for every gauge', () => {
    const unnamed = gauges.STATIONS.filter(one => [one.operator, one.name].some(said => !said))
    expect(unnamed).toStrictEqual([])
  })

  it('holds some gauges as anchors and leaves the rest to be placed', () => {
    const anchors = gauges.STATIONS.filter(one => one.anchor)
    expect(anchors.length).toBeGreaterThan(0)
    expect(anchors.length).toBeLessThan(gauges.STATIONS.length)
  })
})

describe('a gauge’s names', () => {
  it.each([
    {
      name  : 'Apprenticeshop, Rockland, ME',
      named : { locality: 'Rockland', name: 'Apprenticeshop, Rockland', title: 'Apprenticeshop' }
    },
    { name: 'Portland, Maine', named: { locality: null, name: 'Portland', title: 'Portland' } }
  ])('drop the state every gauge shares and split $name at its town', ({ name, named }) => {
    expect(gauges.namesOf({ name })).toStrictEqual(named)
  })
})

describe('projecting the coast', () => {
  it('keeps every gauge inside the plate it is drawn on', () => {
    const strays = gauges.STATIONS.filter(station => {
      const [x, y] = place(station)
      return [x >= 0, x <= CHART.width, y >= 0, y <= CHART.height].includes(false)
    })
    expect(strays.map(one => one.name)).toStrictEqual([])
  })

  it('puts a gauge further north higher up the plate', () => {
    const ordered = gauges.STATIONS.toSorted((one, other) => other.latitude - one.latitude)
    expect(place(ordered[0]!)[1]).toBeLessThan(place(ordered.at(-1)!)[1])
  })

  it('puts a gauge further east further to the right', () => {
    const ordered = gauges.STATIONS.toSorted((one, other) => one.longitude - other.longitude)
    expect(place(ordered[0]!)[0]).toBeLessThan(place(ordered.at(-1)!)[0])
  })

  it('holds one scale to within a few parts in a hundred, wherever on the coast it is read', () => {
    const pairs = gauges.STATIONS.flatMap((one, index) =>
      gauges.STATIONS.slice(index + 1).map(other => ({ ground: apart(one, other), plate: far(one, other) })))
    const scales = pairs.filter(pair => pair.ground > 5).map(pair => pair.plate / pair.ground)
    expect(spread(scales) / Math.min(...scales)).toBeLessThan(0.03)
  })

  it('keeps the bearing between two gauges as it is on the ground', () => {
    const [one, other] = [gauges.STATIONS[0]!, gauges.STATIONS.at(-1)!]
    const ground       = Math.atan2(
      (other.longitude - one.longitude) * Math.cos((one.latitude + other.latitude) / 2 * svg.DEGREE),
      other.latitude - one.latitude
    )
    const plate = Math.atan2(place(other)[0] - place(one)[0], place(one)[1] - place(other)[1])
    expect(Math.abs(ground - plate)).toBeLessThan(0.01)
  })

  it.each(gauges.STATIONS.slice(0, 4))('reads $name back off the plate where it was placed from', station => {
    expect(locate(place(station)))
      .toStrictEqual([expect.closeTo(station.longitude, 6), expect.closeTo(station.latitude, 6)])
  })
})

describe('the map', () => {
  it('draws one pin for every place a gauge stands rather than one for every gauge', () => {
    expect(PINS).toHaveLength(gauges.sites().length)
    expect(gauges.sites().length).toBeLessThan(gauges.STATIONS.length)
  })

  it('draws no hole in itself', () => {
    expect(drawing).not.toMatch(/NaN|undefined|null/u)
  })

  it('sets an anchor apart from a gauge still to be placed', () => {
    expect(drawing).toContain(of('anchor'))
    expect(drawing).toContain(of('target'))
  })

  it('says how many gauges it holds, for a reader who cannot see it', () => {
    expect(drawing).toContain(`${gauges.STATIONS.length} of them`)
  })
})

describe('the shore behind the gauges', () => {
  it('tones the water and leaves the land as paper, the way a chart does', () => {
    expect(drawing.indexOf('tm-coast-sea')).toBeLessThan(drawing.indexOf('tm-coast-land'))
    expect(drawing).toContain(of('ground'))
  })

  it('holds the shore inside the plate, so the land never spills past the paper', () => {
    expect(drawing).toContain('clip-path="url(#tm-coast-plate)"')
  })

  it('traces the shore through the same projection that places the gauges', () => {
    const [first, second] = [coast.COASTLINE[0]![0]!, coast.COASTLINE[0]![1]!]
    const [x, y]          = place({ latitude: first[1]!, longitude: first[0]! })
    const line            = trace({ coordinates: [[...first], [...second]], type: 'LineString' })
    const [, left, top]   = /^M(-?[\d.]+),(-?[\d.]+)/u.exec(line)!
    expect(svg.distance([Number(left), Number(top)], [x, y])).toBeLessThan(0.1)
  })

  it('carries the islands beside the mainland, since the gauges sit among them', () => {
    expect(coast.COASTLINE.length).toBeGreaterThan(50)
    expect(coast.COASTLINE[0]!.length).toBeGreaterThan(1000)
  })

  it.each([
    { at: [-70.76, 43.07], name: 'Portsmouth, New Hampshire' },
    { at: [-66.93, 44.88], name: 'Campobello Island, New Brunswick' }
  ] as const)('carries the land past Maine, so $name reads as land', ({ at }) => {
    expect(geoContains(coast.SHORE, [...at])).toBe(true)
  })

  it('takes the shore from a boundary clipped to it, which puts the water off the land', () => {
    const offshore = gauges.STATIONS.filter(station => !geoContains(coast.SHORE, coast.lonLat(station)))
    expect(offshore.length).toBeGreaterThan(0)
  })

  it('takes the shape the gauges cover, so they fill the plate rather than a band across it', () => {
    const spots  = gauges.STATIONS.map(station => place(station))
    const across = spread(spots.map(([x]) => x))
    const down   = spread(spots.map(([, y]) => y))
    expect(across / (CHART.width - 2 * CHART.margin)).toBeGreaterThan(0.9)
    expect(down / (CHART.height - 2 * CHART.margin)).toBeGreaterThan(0.9)
  })
})

describe('the pins the map draws', () => {
  it('draws two gauges that would cover one another far enough apart to reach each', () => {
    expect(svg.distance(seat('Hohonu_tide_GMRI_Pier_Portland_ME'), seat('NWLON_8418150'))).toBeGreaterThan(15)
  })

  it.each(gauges.sites().map(([first]) => first!))(
    'lets a keyboard reach the pin for $name, which it names',
    station => {
      const held = pin(station.station)
      expect(markup.attributeOf(held.node, 'tabindex')).toBe('0')
      expect(markup.attributeOf(held.node, 'role')).toBe('button')
      expect(markup.attributeOf(held.node, 'aria-label')).toBe(station.name)
    }
  )

  it('breaks the seat of a gauge the catalog records a removal date for', () => {
    const gone = gauges.STATIONS.find(station => station.retired)!
    const held = gauges.STATIONS.find(station => !station.retired)!
    expect(marks(gone.station)).toContain('tm-pin-retired')
    expect(marks(held.station)).not.toContain('tm-pin-retired')
  })

  it('draws the key its removed mark the same way the map draws the gauge', () => {
    expect(coast.keyMark('retired')).toContain('tm-pin-retired')
    expect(coast.keyMark('anchor')).not.toContain('tm-pin-retired')
  })

  it('gives every mark the key names a shape of its own, so the three read apart', () => {
    expect(new Set(gauges.KEY.map(one => shape(one.mark))).size).toBe(gauges.KEY.length)
  })

  it('runs a leader back from a pin it moved to the place that pin stands for', () => {
    expect(drawing).toContain(`class="${of('leader')}"`)
  })

})

describe('where the map seats its pins', () => {
  it('draws a leader beneath the pins rather than inside one, so its dot holds still as a pin grows', () => {
    const leaders = markup.marked(DRAWN, of('leader'))
    expect(leaders.length).toBeGreaterThan(0)
    expect(leaders.filter(one => PINS.some(held => one.above.includes(held.node)))).toStrictEqual([])
  })

  it('seats no pin over another, so every one can be reached at its own center', () => {
    const seats = PINS.map(one => seat(markup.attributeOf(one.node, 'data-station')!))
    const gaps  = seats.flatMap((one, index) => seats.slice(index + 1).map(other => svg.distance(one, other)))
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2 * CHART.pin.seat)
  })

  it('orders the pins for the keyboard along the coast, from west to east', () => {
    const east = PINS.map(one => gauges.STATIONS.find(station =>
      station.station === markup.attributeOf(one.node, 'data-station'))!.longitude)
    expect(east).toStrictEqual(east.toSorted((one, other) => one - other))
  })
})

describe('the map cut to a thumbnail', () => {
  it('shows the window it is given and keeps every pin the whole map carries', () => {
    const cut = coast.coastChart(gauges.STATIONS, CHART, [0, 7, 720, 480])
    expect(markup.attributeOf(markup.elementsIn(cut)[0]!.node, 'viewBox')).toBe('0 7 720 480')
    expect(cut.match(/class="tm-pin /gu)).toHaveLength(coast.coastChart().match(/class="tm-pin /gu)!.length)
  })
})
