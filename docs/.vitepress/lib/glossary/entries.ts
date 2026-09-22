/**
 * One word the site explains the first time a page uses it, so a reader meets
 * the vocabulary without leaving the sentence they are in.
 */
export interface Entry {
  /** Every other spelling and inflection a page may write, matched exactly as given. */
  aliases?   : readonly string[]
  /** What the word means, in the plainest words that stay accurate. */
  definition : string
  /** The page that treats the word at length, where the site has one. */
  href?      : string
  /**
   * The body that defines the word or operates the thing it names, for a term
   * the project did not coin, with the words the link reads under.
   */
  source?    : { said: string, url: string }
}

/**
 * The words the site explains, keyed by the spelling the pages use most. Each
 * one is a term a reader meets on a page here rather than a general glossary
 * of the field, so an entry lands as the page that needs it lands.
 */
export const GLOSSARY: Record<string, Entry> = {
  altimetry: {
    aliases    : ['altimeter', 'altimeters', 'satellite altimetry'],
    definition : 'Measuring the height of a water surface from orbit, by timing a radar pulse down '
               + 'to the water and back. It gives a height above a reference surface rather than a '
               + 'distance from anything on the ground.'
  },
  'CO-OPS': {
    aliases    : ['Center for Operational Oceanographic Products and Services'],
    definition : 'The NOAA office that runs the national network of reference tide gauges and '
               + 'publishes their water levels. Its Maine stations are the ones whose datums are '
               + 'already established, which is why they serve here as the standard.',
    href       : '/sources/stations',
    source     : { said: 'Visit CO-OPS', url: 'https://tidesandcurrents.noaa.gov/' }
  },
  crossover: {
    aliases    : ['crossovers'],
    definition : 'A place where a northbound pass and a southbound pass cover the same water, so '
               + 'the same surface is measured twice a short time apart. The difference between '
               + 'the two is what a crossover correction reduces.',
    href       : '/related-work/satellite'
  },
  datum: {
    aliases    : ['datums', 'vertical datum', 'vertical datums'],
    definition : 'The surface a height is measured from. Two heights can only be compared once '
               + 'both are expressed against the same datum, which is most of the work in '
               + 'comparing a gauge against a satellite.',
    href       : '/background/network'
  },
  Earthdata: {
    aliases    : ['NASA Earthdata'],
    definition : 'The NASA service that holds the mission archives and the account a download is '
               + 'authorized against. A free account plus one login is all the access this project '
               + 'needs.',
    href       : '/reproduce/clone',
    source     : { said: 'Search Earthdata', url: 'https://search.earthdata.nasa.gov/' }
  },
  ERDDAP: {
    definition : 'A data server that publishes a table or a grid over the web, with the query '
               + 'written into the address. The Maine gauge network serves its water levels '
               + 'through one.',
    href       : '/sources/stations',
    source     : { said: 'ERDDAP documentation', url: 'https://data.neracoos.org/erddap/information.html' }
  },
  estuary: {
    aliases    : ['estuaries', 'estuarine'],
    definition : 'Where a river meets the sea and the water is part fresh and part salt. A gauge '
               + 'at the head of one sees a different tide from a gauge on the open coast, which '
               + 'is why the comparison is run across both.',
    href       : '/related-work/water'
  },
  geoid: {
    definition : 'The surface the earth\u2019s own gravity would settle a still sea into, which is '
               + 'the reference a height above sea level is measured from on land. A model of it is '
               + 'what converts between a height above the ellipsoid and a height above NAVD 88.'
  },
  GMRI: {
    aliases    : ['Gulf of Maine Research Institute'],
    definition : 'The research institute that operates the low-cost gauge network this project '
               + 'reads, and whose Coastal Dynamics Lab holds the surveyed sensor elevations.',
    source     : { said: 'Visit GMRI', url: 'https://gmri.org/' }
  },
  GNSS: {
    aliases    : ['Global Navigation Satellite System'],
    definition : 'The satellite positioning a survey crew uses to fix a point on the ground to '
               + 'within a few centimeters. A sensor elevation established this way is the number '
               + 'this project is trying to recover from orbit instead.',
    href       : '/background/network'
  },
  granule: {
    aliases    : ['granules'],
    definition : 'One file of a mission archive, covering one stretch of one pass over one window '
               + 'of time. A fetch asks for the granules that cover a place and a period rather '
               + 'than for a whole archive.'
  },
  Greenstream: {
    definition : 'One of the two makers of the low-cost gauges in Maine\u2019s network, beside '
               + 'Hohonu. The catalog records which maker a gauge came from, read from the prefix '
               + 'of its dataset id.',
    href       : '/sources/stations'
  },
  Harmony: {
    definition : 'The NASA service that subsets a product before it is downloaded, so a request '
               + 'returns the part of a granule that covers a place rather than the whole of it.',
    href       : '/reproduce/clone'
  },
  Hohonu: {
    definition : 'One of the two makers of the low-cost gauges in Maine\u2019s network, whose '
               + 'dashboard publishes the kind of sensor at each of its stations.',
    href       : '/sources/stations',
    source     : { said: 'Visit Hohonu', url: 'https://www.hohonu.io/' }
  },
  KaRIn: {
    aliases    : ['Ka-band Radar Interferometer'],
    definition : 'The instrument on the satellite that measures water height across two wide '
               + 'strips at once rather than along a single line beneath it. It is what makes a '
               + 'reading near a coast possible at all.',
    href       : '/related-work/satellite',
    source     : { said: 'The SWOT mission', url: 'https://swot.jpl.nasa.gov/' }
  },
  matchup: {
    aliases    : ['matchups'],
    definition : 'One pairing of a satellite reading with a gauge reading of the same water at the '
               + 'same moment. The set of matchups over a gauge is what an estimate of its sensor '
               + 'elevation is fitted to.'
  },
  MLLW: {
    aliases    : ['mean lower low water'],
    definition : 'The tidal datum that averages the lower of each day\u2019s two low tides. A '
               + 'flood forecast is given against it whereas a surveyed gauge reports against '
               + 'NAVD 88, so correcting one with the other needs the offset between them.',
    source     : { said: 'NOAA on tidal datums', url: 'https://tidesandcurrents.noaa.gov/datum_options.html' }
  },
  nadir: {
    definition : 'The point directly beneath the satellite. The instrument reads two strips either '
               + 'side of it and leaves a gap along the line itself, which is why a drawing of a '
               + 'pass shows two swaths rather than one.',
    href       : '/related-work/satellite'
  },
  'NAVD 88': {
    aliases    : ['North American Vertical Datum of 1988'],
    definition : 'The vertical datum most surveyed elevations in the United States are expressed '
               + 'against. A sensor elevation from a field survey usually arrives in it.',
    href       : '/background/network',
    source     : { said: 'NGS on NAVD 88', url: 'https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml' }
  },
  NERACOOS: {
    aliases    : ['Northeastern Regional Association of Coastal Ocean Observing Systems'],
    definition : 'The regional observing association that publishes the Maine gauge records this '
               + 'project reads, serving them through an ERDDAP server.',
    href       : '/sources/stations',
    source     : { said: 'Visit NERACOOS', url: 'https://neracoos.org/' }
  },
  NWLON: {
    aliases    : ['National Water Level Observation Network'],
    definition : 'NOAA\u2019s national network of reference tide gauges, built to track sea level '
               + 'to the millimeter and costly for that reason. Maine has five of them, and they '
               + 'are the standard every other gauge here is judged against.',
    href       : '/background/network',
    source     : { said: 'NOAA on the network', url: 'https://oceanservice.noaa.gov/facts/nwlon.html' }
  },
  pass: {
    aliases    : ['passes'],
    definition : 'One crossing of the satellite over a place. A pass is a moment rather than a '
               + 'period, so a gauge records continuously while a satellite contributes a reading '
               + 'only when one happens.',
    href       : '/related-work/errors'
  },
  'PO.DAAC': {
    aliases    : ['Physical Oceanography Distributed Active Archive Center'],
    definition : 'The NASA archive that distributes the SWOT products and runs the service which '
               + 'cuts a granule down to a place before it is downloaded.',
    source     : { said: 'Visit PO.DAAC', url: 'https://podaac.jpl.nasa.gov/' }
  },
  QARTOD: {
    definition : 'The quality tests a water level reading is put through before it is published, '
               + 'which flag a value that falls out of range, spikes, changes too fast, or sits '
               + 'flat. The network publishes the flags beside the reading rather than dropping '
               + 'what they catch.',
    href       : '/sources/stations',
    source     : { said: 'IOOS on QARTOD', url: 'https://ioos.noaa.gov/project/qartod/' }
  },
  'repeat orbit': {
    aliases    : ['repeat cycle', 'repeat period'],
    definition : 'The time the satellite takes to fly its whole ground track and begin it again, '
               + 'so a given stretch of coast is covered on the same schedule. It sets how fast '
               + 'passes over one gauge can accumulate.',
    href       : '/related-work/satellite'
  },
  residual: {
    aliases    : ['residuals'],
    definition : 'What is left of a measurement once the part being modeled has been taken out. '
               + 'Here it is the disagreement between the two readings of one water surface after '
               + 'both are on the same datum.',
    href       : '/related-work/gauge'
  },
  'root mean square': {
    aliases    : ['RMS'],
    definition : 'The typical size of the gap between two records, worked out by squaring every '
               + 'difference, averaging those, and taking the square root. It is the figure a '
               + 'published study reports when it says how far a satellite height sat from a '
               + 'gauge reading.',
    href       : '/related-work/errors'
  },
  'sea surface height': {
    aliases    : ['sea surface heights', 'sea surface height anomaly'],
    definition : 'The height of the sea measured from orbit against a reference surface. It is the '
               + 'satellite’s side of the comparison, and it arrives as an elevation rather than '
               + 'as a distance.',
    href       : '/related-work/satellite'
  },
  sensor: {
    aliases    : ['sensors', 'sensor elevation', 'sensor offset'],
    definition : 'The downward-looking instrument on a gauge that measures the distance to the '
               + 'water. Its own elevation is the number a survey establishes and the one this '
               + 'project is trying to recover.',
    href       : '/background/network'
  },
  survey: {
    aliases    : ['surveys', 'surveyed', 'geodetic survey'],
    definition : 'A visit that establishes the elevation of a point on the ground with '
               + 'high-precision equipment. It is what a new gauge waits on today before its '
               + 'readings mean anything.',
    href       : '/background/network'
  },
  swath: {
    aliases    : ['swaths'],
    definition : 'The strip of water one side of the instrument covers on a single pass. Two of '
               + 'them run either side of the track, with a gap along the line directly beneath '
               + 'the satellite.',
    href       : '/related-work/satellite'
  },
  'tidal range': {
    definition : 'How far the water rises and falls between low tide and high tide at a place. A '
               + 'large range gives a gauge more to measure and gives any timing error more room '
               + 'to matter.',
    href       : '/related-work/water'
  },
  'tide gauge': {
    aliases    : ['tide gauges', 'gauge', 'gauges'],
    definition : 'An instrument at a fixed place on the shore that records the water level as it '
               + 'rises and falls. A low-cost one measures the distance down to the water rather '
               + 'than an elevation.',
    href       : '/background/network'
  },
  VDatum: {
    definition : 'The NOAA model that converts a height between vertical datums at a place, which '
               + 'is what supplies an offset where a gauge\u2019s own record cannot.',
    source     : { said: 'Visit VDatum', url: 'https://vdatum.noaa.gov/' }
  },
  'water surface elevation': {
    aliases    : ['water surface elevations'],
    definition : 'The height of the water above a datum, which is what a flood forecast needs. A '
               + 'gauge only reports one once the elevation of its own sensor is known.',
    href       : '/background/network'
  }
}
