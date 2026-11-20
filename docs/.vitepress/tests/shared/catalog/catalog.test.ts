import { describe, expect, it } from 'vitest'

import * as catalog          from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG }           from '../../../lib/shared/catalog/schemas.ts'
import { SITE_OF, STATIONS } from '../../../lib/shared/gauges/map/stations.ts'
import { MACHIAS }           from '../../common/catalog/catalog.ts'

/**
 * How many of one service's gauges hold a column, written as the count holding
 * it beside the count listed.
 */
const tally = ([held, of]: readonly number[]): catalog.Tally => ({ held: held!, of: of! })

describe('the gauges along the coast', () => {
  it('runs every gauge from west to east', () => {
    const longitudes = catalog.ALONG.map(station => STATIONS.find(one => one.station === station)!.longitude)
    expect(catalog.ALONG).toHaveLength(catalog.GAUGES)
    expect(longitudes).toStrictEqual(longitudes.toSorted((one, two) => one - two))
  })

  it.each(MACHIAS)('stands %s with every other sensor on its pier', station => {
    expect(SITE_OF.get(station)!.map(one => one.station)).toStrictEqual(MACHIAS)
  })

  it.each([
    { place: 'Portland',                                    station: 'NWLON_8418150'                      },
    { place: 'Portland',                                    station: 'Hohonu_tide_Fore_River_Portland_ME' },
    { place: 'Kennebec River at Calumet Bridge at Augusta', station: 'USGS_tide_Augusta_ME'               },
    { place: 'Wells',                                       station: '8419317'                            }
  ])('names $station after $place, the town it stands in or the place itself where the catalog names no town', ({ place, station }) => {
    expect(catalog.placeOf(station)).toBe(place)
  })

  it.each(CATALOG.towns)('names the town $text beside a gauge the catalog carries', town => {
    expect(SITE_OF.has(town.station)).toBe(true)
  })
})

describe('the columns and the places filling them', () => {
  it('fills every column from a place the ledger names', () => {
    expect(catalog.COLUMNS.flatMap(column => column.places).filter(place => !CATALOG.places.includes(place))).toStrictEqual([])
  })

  it('names every place the ledger stands somewhere a column is filled from', () => {
    expect(CATALOG.places.filter(place => !catalog.COLUMNS.some(column => column.places.includes(place)))).toStrictEqual([])
  })

  it('fills a column from two places where its Filled From cell joins them', () => {
    expect(catalog.COLUMNS.find(column => column.name === 'station')!.places.map(place => place.short)).toStrictEqual(['ERDDAP', 'CO-OPS'])
  })

  it('stands the groups in the order of the places filling them, a pair just after the first of the two', () => {
    expect(catalog.GROUPS.map(group => group.places.map(place => place.short).join(' and '))).toStrictEqual([
      'ERDDAP', 'ERDDAP and CO-OPS', 'CO-OPS', 'USGS', 'NGS', 'VDatum', 'Vendor', 'Offset', 'Previous table', 'Previous table and CO-OPS'
    ])
  })

  it('groups every column once', () => {
    expect(catalog.GROUPS.flatMap(group => group.columns).map(column => column.name).toSorted())
      .toStrictEqual(catalog.COLUMNS.map(column => column.name).toSorted())
  })
})

describe('what a column holds across the gauges', () => {
  it.each(catalog.COLUMNS.map(column => column.name))('counts every gauge once across the values %s holds', name => {
    expect(catalog.valuesOf(name).values.flatMap(one => one.stations).toSorted()).toStrictEqual(STATIONS.map(one => one.station).toSorted())
  })

  it.each(catalog.COLUMNS.map(column => column.name))('sets the gauges %s leaves empty last, and the rest most held first', name => {
    const { values } = catalog.valuesOf(name)
    const held       = values.filter(one => one.value !== null).map(one => one.stations.length)
    expect(values.findIndex(one => one.value === null)).toBeOneOf([-1, values.length - 1])
    expect(held).toStrictEqual(held.toSorted((one, two) => two - one))
  })

  it('reads a column holding a value of its own at every gauge as held', () => {
    expect(catalog.valuesOf('station')).toStrictEqual({ each: true, values: [{ hue: CATALOG.hues.values[0], stations: expect.any(Array), value: 'held' }] })
  })

  it.each([
    { hue: CATALOG.hues.standing.true,  value: 'true'  },
    { hue: CATALOG.hues.standing.false, value: 'false' }
  ])('paints an anchor’s standing $value in the hue the site gives it everywhere', ({ hue, value }) => {
    expect(catalog.valuesOf('anchor').values.find(one => one.value === value)!.hue).toBe(hue)
  })

  it('paints the gauges a column leaves empty in the empty hue', () => {
    expect(catalog.valuesOf('retired').values.at(-1)).toMatchObject({ hue: CATALOG.hues.empty, value: null })
  })

  it.each([
    { held: catalog.GAUGES, name: 'station'         },
    { held: 0,              name: 'sensor_navd88_m' },
    { held: 1,              name: 'retired'         }
  ])('counts $held gauges holding $name', ({ held, name }) => {
    expect(catalog.heldBy(name)).toBe(held)
    expect(catalog.emptied(name)).toBe(held === 0)
  })
})

describe('what a column holds at one place', () => {
  it.each(MACHIAS.map((station, index) => [station, ['radar', 'ultrasonic'][index]] as const))('reads what %s holds alone, %s', (station, sensor) => {
    expect(catalog.valueAt(station, 'sensor')).toBe(sensor)
  })

  it.each(MACHIAS)('names both sensors’ values on the pier %s stands on where they differ, once each', station => {
    expect(catalog.heldAt(station, 'sensor')).toBe('radar, ultrasonic')
  })

  it('names a value the pier’s sensors share once', () => {
    expect(catalog.heldAt(MACHIAS[0]!, 'operator')).toBe(catalog.valueAt(MACHIAS[1]!, 'operator'))
  })

  it.each([
    { name: 'retired', station: MACHIAS[0]!                  },
    { name: 'sensor',  station: 'Hohonu_tide_Port_Clyde_ME' }
  ])('reads a place where every gauge leaves $name empty as empty, at $station', ({ name, station }) => {
    expect(catalog.heldAt(station, name)).toBeNull()
  })
})

describe('which gauges hold a column', () => {
  it.each([
    { coops: [6, 6], erddap: [24, 24], said: 'Every one of the 30 gauges holds it.'                                                   },
    { coops: [0, 6], erddap: [0, 24],  said: 'All 30 gauges leave it empty.'                                                          },
    { coops: [6, 6], erddap: [0, 24],  said: 'Only the six CO-OPS stations hold it.'                                                  },
    { coops: [1, 6], erddap: [0, 24],  said: 'Only one of the six CO-OPS stations holds it.'                                          },
    { coops: [2, 6], erddap: [0, 24],  said: 'Only two of the six CO-OPS stations hold it.'                                           },
    { coops: [0, 6], erddap: [24, 24], said: 'All 24 gauges the ERDDAP lists hold it, and none of the six CO-OPS stations does.'      },
    { coops: [0, 6], erddap: [15, 24], said: '15 of the 24 gauges the ERDDAP lists hold it, and none of the six CO-OPS stations does.' },
    { coops: [6, 6], erddap: [15, 24], said: '15 of the 24 gauges the ERDDAP lists hold it, and so do all six CO-OPS stations.'       },
    { coops: [1, 6], erddap: [24, 24], said: 'All 24 gauges the ERDDAP lists hold it, and so does one of the six CO-OPS stations.'   },
    { coops: [3, 6], erddap: [15, 24], said: '15 of the 24 gauges the ERDDAP lists hold it, and so do three of the six CO-OPS stations.' },
    { coops: [3, 12], erddap: [0, 24], said: 'Only three of the 12 CO-OPS stations hold it.'                                          }
  ])('says “$said” where the ERDDAP’s gauges hold it $erddap and the CO-OPS stations $coops', ({ coops, erddap, said }) => {
    expect(catalog.holders(tally(erddap), tally(coops))).toBe(said)
  })

  it.each([
    { name: 'station', said: `Every one of the ${catalog.GAUGES} gauges holds it.` },
    { name: 'retired', said: 'Only one of the six CO-OPS stations holds it.'       }
  ])('says which gauges hold $name, counting the catalog’s own rows', ({ name, said }) => {
    expect(catalog.whoHolds(name)).toBe(said)
  })
})
