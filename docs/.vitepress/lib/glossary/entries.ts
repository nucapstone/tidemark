import { ALL_SOURCES } from '../config/sources.ts'
import type { Entry }  from '../shared/site/content-schemas.ts'
import { pageRoute }   from '../shared/site/routes.ts'

/**
 * The words the site explains, keyed by the spelling the pages use most. Each
 * one is a term a reader meets on a page here rather than a general glossary of
 * the field, so an entry lands as the page that needs it lands.
 */
export const GLOSSARY: Record<string, Entry> = {
  altimetry: {
    aliases    : ['altimeter', 'altimeters', 'satellite altimetry'],
    definition : 'Measuring the height of a water surface from orbit, by timing a radar pulse down '
               + 'to the water and back. It gives a height above a reference surface rather than a '
               + 'distance from anything on the ground.'
  },

  AVISO: {
    aliases    : ['AVISO+'],
    definition : 'The service that builds the SWOT Level 3 products from the Level 2 heights under '
               + 'the license of CNES, whose THREDDS server answers a fetch with the part of each '
               + 'pass near the gauges for a free AVISO+ account.',
    href       : pageRoute('data', 'swot'),
    source     : { said: 'Visit AVISO', url: 'https://www.aviso.altimetry.fr/' }
  },

  'CO-OPS': {
    aliases    : ['Center for Operational Oceanographic Products and Services'],
    definition : 'The NOAA office that runs the national network of tide stations and '
               + 'publishes their water levels. Its Maine stations have datums an agency has already '
               + 'established, which is why they serve here as anchors beside the USGS gauges.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'Visit CO-OPS', url: 'https://tidesandcurrents.noaa.gov/' }
  },

  crossover: {
    aliases    : ['crossovers'],
    definition : 'A place where a northbound pass and a southbound pass cover the same water, so '
               + 'the same surface is measured twice a short time apart. The difference between '
               + 'the two is what a crossover correction reduces.',
    href       : pageRoute('studies', 'satellite')
  },

  cycle: {
    aliases    : ['cycles'],
    definition : 'One full repeat of the satellite’s ground track, in which each of the 584 '
               + 'passes SWOT numbers flies once and in the same order. SWOT numbers its cycles '
               + 'from the first, and a pass keeps its number from one cycle to the next.',
    href       : pageRoute('methods', 'schedule')
  },

  datum: {
    aliases    : ['datums', 'vertical datum', 'vertical datums'],
    definition : 'The surface a height is measured from. Two heights can only be compared once '
               + 'both are expressed against the same datum, which is most of the work in '
               + 'comparing a gauge against a satellite.',
    href       : pageRoute('background', 'network')
  },

  Earthdata: {
    aliases    : ['NASA Earthdata'],
    definition : 'The NASA service that holds the mission archives and the account a download is '
               + 'authorized against. A free account plus one login is all the access the Level 2 '
               + 'data needs.',
    href       : pageRoute('reproduce', 'clone'),
    source     : { said: 'Search Earthdata', url: 'https://search.earthdata.nasa.gov/' }
  },

  ERDDAP: {
    definition : 'A data server that publishes a table or a grid over the web, with the query '
               + 'written into the address. The Maine gauge network serves its water levels '
               + 'through one.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'ERDDAP documentation', url: 'https://data.neracoos.org/erddap/information.html' }
  },

  estuary: {
    aliases    : ['estuaries', 'estuarine'],
    definition : 'Where a river meets the sea and the water is part fresh and part salt. A gauge '
               + 'at the head of one records a different tide from a gauge on the open coast, which '
               + 'is why the comparison is run across both.',
    href       : pageRoute('studies', 'water')
  },

  geoid: {
    definition: 'The surface the earth’s own gravity would settle a still sea into, which is '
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
    definition : 'The satellite positioning a survey crew uses to fix a point on the ground. A sensor '
               + 'elevation established this way, under a protocol designed to hold it within five '
               + 'centimeters, is the number this project is trying to recover from orbit instead.',
    href       : pageRoute('background', 'network')
  },

  granule: {
    aliases    : ['granules'],
    definition : 'One file of a mission archive, covering one stretch of one pass over one window '
               + 'of time, which for the SWOT product this project reads is the whole of a pass, '
               + 'half an orbit. A fetch requests the granules that cover a place rather than the '
               + 'whole archive.',
    href       : pageRoute('data', 'swot')
  },

  Greenstream: {
    definition : 'One of the two makers of the low-cost gauges in Maine’s network, beside '
               + 'Hohonu. The catalog records which maker a gauge came from, read from the prefix '
               + 'of its dataset id.',
    href       : pageRoute('data', 'stations')
  },

  Hohonu: {
    definition : 'One of the two makers of the low-cost gauges in Maine’s network, whose '
               + 'dashboard publishes the kind of sensor at each of its stations.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'Visit Hohonu', url: 'https://www.hohonu.io/' }
  },

  KaRIn: {
    aliases    : ['Ka-band Radar Interferometer'],
    definition : 'The instrument on the satellite that measures water height across two wide '
               + 'strips at once rather than along a single line beneath it. It is what makes a '
               + 'reading near a coast possible at all.',
    href       : pageRoute('studies', 'satellite'),
    source     : { said: 'The SWOT mission', url: 'https://swot.jpl.nasa.gov/' }
  },

  matchup: {
    aliases    : ['matchups'],
    definition : 'One pairing of a satellite reading with a gauge reading of the same water at the '
               + 'same moment. The matchups over a gauge, each pass checked against the anchors it '
               + 'crosses, are what an estimate of its sensor elevation is fitted to.'
  },

  MLLW: {
    aliases    : ['mean lower low water'],
    definition : 'The tidal datum that averages the lower of each day’s two low tides. A '
               + 'flood forecast is given against it whereas a surveyed gauge reports against '
               + 'NAVD 88, so correcting one with the other needs the offset between them.',
    source     : { said: 'NOAA on tidal datums', url: 'https://tidesandcurrents.noaa.gov/datum_options.html' }
  },

  nadir: {
    definition : 'The point directly beneath the satellite. The instrument reads two strips either '
               + 'side of it and leaves a gap along the line itself, which is why a drawing of a '
               + 'pass shows two swaths rather than one.',
    href       : pageRoute('studies', 'satellite')
  },

  'NAVD 88': {
    aliases    : ['North American Vertical Datum of 1988'],
    definition : 'The vertical datum most surveyed elevations in the United States are expressed '
               + 'against. A sensor elevation from a field survey usually arrives in it.',
    href       : pageRoute('background', 'network'),
    source     : {
      said : 'NGS on NAVD 88',
      url  : 'https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml'
    }
  },

  NERACOOS: {
    aliases    : ['Northeastern Regional Association of Coastal Ocean Observing Systems'],
    definition : 'The regional observing association that publishes the series of the Maine '
               + 'low-cost gauges and the USGS gauges this project reads, serving them through an '
               + 'ERDDAP server.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'Visit NERACOOS', url: 'https://neracoos.org/' }
  },

  NWLON: {
    aliases    : ['National Water Level Observation Network'],
    definition : 'NOAA’s national network of tide stations, built to track sea level '
               + 'to the millimeter and costly for that reason. Maine has five of them, and they '
               + 'anchor the comparison beside the USGS gauges, since an agency has already '
               + 'established their vertical reference.',
    href       : pageRoute('background', 'network'),
    source     : { said: 'NOAA on the network', url: 'https://oceanservice.noaa.gov/facts/nwlon.html' }
  },

  'PO.DAAC': {
    aliases    : ['Physical Oceanography Distributed Active Archive Center'],
    definition : 'The NASA archive that distributes the SWOT Level 2 products, whose OPeNDAP service '
               + 'answers a fetch with the part of each pass near the gauges, a pass the '
               + 'service does not serve downloading whole first.',
    source     : { said: 'Visit PO.DAAC', url: 'https://podaac.jpl.nasa.gov/' }
  },

  QARTOD: {
    definition : 'The quality tests a water level reading is put through before it is published, '
               + 'which flag a value that falls out of range, spikes, changes too fast, or sits '
               + 'flat. The network publishes the flags beside the reading rather than dropping '
               + 'what they catch.',
    href       : pageRoute('data', 'series'),
    source     : { said: 'IOOS on QARTOD', url: 'https://ioos.noaa.gov/project/qartod/' }
  },

  'repeat orbit': {
    definition : 'An orbit whose whole ground track the satellite flies again in every cycle, so '
               + 'a given stretch of coast is covered on the same schedule.',
    href       : pageRoute('methods', 'schedule')
  },

  'repeat period': {
    definition : 'The time one cycle takes, about 21 days for SWOT, which sets how fast passes '
               + 'over one gauge can accumulate.',
    href       : pageRoute('methods', 'schedule')
  },

  residual: {
    aliases    : ['residuals'],
    definition : 'What is left of a measurement once the part being modeled has been taken out. '
               + 'Here it is the disagreement between the two readings of one water surface after '
               + 'both are on the same datum.',
    href       : pageRoute('studies', 'gauge')
  },

  'root mean square': {
    aliases    : ['RMS'],
    definition : 'The typical size of the gap between two series, worked out by squaring every '
               + 'difference, averaging those, and taking the square root. It is the figure a '
               + 'published study reports when it says how far a satellite height sat from a '
               + 'gauge reading.',
    href       : pageRoute('studies', ALL_SOURCES)
  },

  'sea surface height': {
    aliases    : ['sea surface heights', 'sea surface height anomaly'],
    definition : 'The height of the sea measured from orbit against a reference surface. It is the '
               + 'satellite’s side of the comparison, and it arrives as an elevation rather than '
               + 'as a distance.',
    href       : pageRoute('studies', 'satellite')
  },

  sensor: {
    aliases    : ['sensors', 'sensor elevation'],
    definition : 'The downward-looking instrument on a gauge that measures the distance to the '
               + 'water. Its own elevation is the number a survey establishes and the one this '
               + 'project is trying to recover.',
    href       : pageRoute('background', 'network')
  },

  survey: {
    aliases    : ['surveys', 'surveyed', 'geodetic survey'],
    definition : 'A visit that establishes the elevation of a point on the ground with '
               + 'high-precision equipment. It is what a new gauge waits on today before its '
               + 'readings mean anything.',
    href       : pageRoute('background', 'network')
  },

  swath: {
    aliases    : ['swaths'],
    definition : 'The strip of water one side of the instrument covers on a single pass. Two of '
               + 'them run either side of the track, with a gap along the line directly beneath '
               + 'the satellite.',
    href       : pageRoute('studies', 'satellite')
  },

  'tidal range': {
    definition : 'How far the water rises and falls between low tide and high tide at a place. A '
               + 'large range gives a gauge more to measure and gives any timing error more room '
               + 'to matter.',
    href       : pageRoute('studies', 'water')
  },

  'tide gauge': {
    aliases    : ['tide gauges', 'gauge', 'gauges'],
    definition : 'An instrument at a fixed place on the shore that records the water level as it '
               + 'rises and falls. A low-cost one measures the distance down to the water rather '
               + 'than an elevation.',
    href       : pageRoute('background', 'network')
  },

  VDatum: {
    definition : 'The NOAA model that converts a height between vertical datums at a place, which '
               + 'is what supplies an offset where a gauge’s own series cannot.',
    source     : { said: 'Visit VDatum', url: 'https://vdatum.noaa.gov/' }
  },

  'water surface elevation': {
    aliases    : ['water surface elevations'],
    definition : 'The height of the water above a datum, which is what a flood forecast needs. A '
               + 'gauge only reports one once the elevation of its own sensor is known.',
    href       : pageRoute('background', 'network')
  }
}
export const GLOSSARY_TERM = 'GlossaryTerm'
