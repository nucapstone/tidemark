import { describe, expect, it } from 'vitest'

import { STEPS }     from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as commands from '../../../../docs/.vitepress/lib/shared/command/commands.ts'
import * as readings from '../../../../docs/.vitepress/lib/shared/command/readings.ts'
import { ANYTIME }   from '../../../../docs/.vitepress/lib/shared/command/sentences.ts'
import * as gauges   from '../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'

const OPTIONS = commands.SUBCOMMANDS.flatMap(subcommand => subcommand.options)

const optionOf = (name: string): commands.Option => OPTIONS.find(option => option.name === name)!

const valued = (found: readonly readings.Reading[], value: string): readings.Reading =>
  found.find(reading => reading.value === value)!

describe('the gauges', () => {
  const found = readings.listed('GAUGES')

  it('offer every gauge the station catalog lists, in the order of their names', () => {
    expect(found.map(reading => reading.value)).toStrictEqual(gauges.STATIONS.map(station => station.station))
  })

  it.each([
    { names: ['Port Clyde, St. George', 'Port Clyde'], station: 'Hohonu_tide_Port_Clyde_ME' },
    { names: ['Machias, radar'], station: 'Hohonu_tide_Machias_radar' },
    { names: ['Machias, ultrasonic'], station: 'Hohonu_tide_Machias_ultrasonic' },
    {
      names   : ['Kennebec River at Calumet Bridge at Augusta', 'Kennebec River at Augusta'],
      station : 'USGS_tide_Augusta_ME'
    }
  ])('name $station as a reader knows it, longest first', ({ names, station }) => {
    expect(valued(found, station).names).toStrictEqual(names)
  })
})

describe('what the foot says of a gauge', () => {
  const found = readings.listed('GAUGES')

  it.each([
    {
      readings: [
        'Machias, a Hohonu radar gauge run by the Gulf of Maine Research Institute.',
        'Machias, a Hohonu radar gauge.',
        'Machias.'
      ],
      station: 'Hohonu_tide_Machias_radar'
    },
    {
      readings: [
        'Port Clyde, St. George, a Hohonu gauge run by the Gulf of Maine Research Institute.',
        'Port Clyde, St. George, a Hohonu gauge.',
        'Port Clyde, St. George.'
      ],
      station: 'Hohonu_tide_Port_Clyde_ME'
    }
  ])('read the low-cost gauge $station by what the catalog holds of its kind and who runs it, then shorter', ({ readings: said, station }) => {
    expect(valued(found, station).readings).toStrictEqual(said)
  })

  it('read a gauge its vendor runs by the vendor alone', () => {
    const said = ['Rockland Public Landing, Rockland, a Brown University gauge.', 'Rockland Public Landing, Rockland.']
    expect(valued(found, 'brown_tide_ME_RPL').readings).toStrictEqual(said)
  })

  it.each([
    {
      readings: [
        `Kennebec River at Gardiner, a USGS gauge. ${gauges.STANDING.anchor}`,
        'Kennebec River at Gardiner, a USGS gauge.',
        'Kennebec River at Gardiner.'
      ],
      station: 'USGS_tide_Gardiner_ME'
    },
    {
      readings : [`Portland, a NOAA CO-OPS microwave gauge. ${gauges.STANDING.anchor}`, 'Portland, a NOAA CO-OPS microwave gauge.', 'Portland.'],
      station  : 'NWLON_8418150'
    }
  ])('read $station, an agency’s gauge, with its established reference, naming no one beside '
   + 'the agency that runs it', ({ readings: said, station }) => {
    expect(valued(found, station).readings).toStrictEqual(said)
  })
})

describe('the steps and the studies', () => {
  it('offer every step the graph declares, read by the first sentence of what it says', () => {
    const found = readings.listed('STEPS')
    expect(found.map(reading => reading.value)).toStrictEqual(STEPS.map(step => step.name))
    expect(valued(found, 'catalog').readings[0])
      .toBe('Reads the station catalog the package ships from `stations.parquet`, on every run.')
  })

  it('name a study by its authors and year, and read its title, then its main clause, then '
   + 'where it appeared', () => {
    const study = valued(readings.listed('KEYS'), 'bazzi2025')
    expect(study.names).toStrictEqual(['Bazzi et al. 2025'])
    expect(study.readings.slice(1)).toStrictEqual([
      'Assessing SWOT Interferometric SAR Altimetry for Inland Water Monitoring: Insights From Lake Léman.',
      'Assessing SWOT Interferometric SAR Altimetry for Inland Water Monitoring.',
      'Bazzi et al. 2025, Frontiers in Remote Sensing.'
    ])
  })

  it('read a study that names no journal by its authors and year alone', () => {
    const study = valued(readings.listed('KEYS'), 'codiga2011')
    expect(study.readings.at(-1)).toBe('Codiga 2011.')
  })

  it('offer nothing for an argument no list holds', () => {
    expect(readings.listed('ROOMS')).toStrictEqual([])
  })
})

describe('the closed sets, the numbers, and the errands', () => {
  it('read each band by what its declaration says it means, then by its first clause', () => {
    const band = valued(readings.choices(optionOf('--quality-flag')), 'suspect')
    expect(band.readings).toStrictEqual([
      optionOf('--quality-flag').readings.suspect,
      'A flag from 1 up to 2³⁰ − 1.'
    ])
  })

  it('name a value as the sentence spells it, and read nothing its declaration leaves unsaid', () => {
    expect(readings.choices(optionOf('--reference'), { navd88: 'NAVD 88' }).map(reading => reading.names[0]))
      .toStrictEqual(['ellipsoid', 'NAVD 88'])
    expect(readings.choices(optionOf('--collection-variant')).filter(reading => reading.readings.length > 0)).toStrictEqual([])
  })

  it('offer a number’s presets largest first, and none for an option that has none', () => {
    const found = readings.presets(optionOf('--radius-m'))
    expect(found.map(reading => reading.names[0]))
      .toStrictEqual(['50 km', '20 km', '10 km', '5 km', '2 km', '1 km'])
    expect(readings.presets(optionOf('--quality-flag'))).toStrictEqual([])
  })

  it('name each errand as the menu does and read the first sentence of its summary', () => {
    const found = readings.errands()
    expect(found.map(reading => reading.names[0])).toStrictEqual(ANYTIME.map(errand => errand.name))
    expect(valued(found, 'tidemark catalog').readings).toStrictEqual([
        'Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS metadata API, '
      + 'and the USGS Water Data API.',
      'Rebuilds the station catalog from the NERACOOS ERDDAP.'
    ])
  })
})

describe('matching a search', () => {
  const clyde = valued(readings.listed('GAUGES'), 'Hohonu_tide_Port_Clyde_ME')

  it.each([
    { query: '', matched: true },
    { query: 'st george', matched: true },
    { query: 'PORT  hohonu', matched: true },
    { query: 'port boston', matched: false }
  ])('matches “$query” where every word appears, ignoring case', ({ matched, query }) => {
    expect(readings.matches(clyde, query)).toBe(matched)
  })
})
