import type { Entry } from '../shared/site/content-schemas.ts'
import { pageRoute }  from '../shared/site/routes.ts'

/**
 * The entries for the terms the comparison of SWOT with a gauge is written in,
 * each beside the study the site takes its meaning from.
 */
export const COMPARISON: Record<string, Entry> = {
  anchor: {
    aliases    : ['anchors'],
    definition : 'A gauge whose vertical reference an agency has already established, meaning a '
               + 'NOAA station or a USGS gauge. Its levels fix the zero point of the comparison, the way '
               + 'standard stars fix the zero point of a survey’s brightness scale.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'Padmanabhan et al. 2008', url: 'https://doi.org/10.1086/524677' }
  },

  'cross-track distance': {
    aliases    : ['cross-track distances'],
    definition : 'How far a point sits across the swath from the track directly beneath the '
               + 'satellite. SWOT’s systematic errors change with it, so one pass’s error reaches two '
               + 'gauges at different distances by different amounts.',
    href       : pageRoute('methods', 'schedule'),
    source     : { said: 'Dibarboure et al. 2022', url: 'https://doi.org/10.3390/rs14236070' }
  },

  'distance to water': {
    definition : 'What a low-cost gauge’s sensor measures, the distance from the sensor down to '
               + 'the water surface beneath it. Subtracting it from the sensor elevation gives the water '
               + 'surface elevation.',
    href       : pageRoute('methods', 'comparison'),
    source     : { said: 'Baranes et al. 2026', url: 'https://doi.org/10.3389/fclim.2026.1757212' }
  },

  'dynamic atmospheric correction': {
    definition : 'The sea surface’s response to air pressure and wind, which the SWOT product '
               + 'removes from the height it maps. A gauge records that response, so a height compared '
               + 'with a gauge adds the correction back.',
    href       : pageRoute('data', 'swot'),
    source     : { said: 'Lichtman et al. 2025', url: 'https://doi.org/10.1029/2024EA004104' }
  },

  ellipsoid: {
    aliases    : ['ellipsoids', 'reference ellipsoid'],
    definition : 'The smooth, slightly flattened sphere a satellite’s altitude is measured above, '
               + 'and so the surface a height from orbit starts on. A height on it moves onto a datum such '
               + 'as NAVD 88 before it meets a gauge’s.',
    href       : pageRoute('methods', 'heights'),
    source     : { said: 'Lichtman et al. 2025', url: 'https://doi.org/10.1029/2024EA004104' }
  },

  'mean difference': {
    aliases    : ['mean differences'],
    definition : 'The average of the residuals with their signs kept, which the comparisons of '
               + 'SWOT with gauges report as the bias. Gaps on opposite sides cancel in it, so it '
               + 'measures how far one series sits from the other on average.',
    href       : pageRoute('methods', 'comparison'),
    source     : { said: 'Fan et al. 2026', url: 'https://doi.org/10.13168/agg.2026.0026' }
  },

  'mean sea surface': {
    definition : 'The long-term average height of the sea above the ellipsoid at each place, which '
               + 'the SWOT product subtracts to map an anomaly. Adding it back is one step in recovering '
               + 'the height of the water itself.',
    href       : pageRoute('methods', 'heights'),
    source     : { said: 'Lichtman et al. 2025', url: 'https://doi.org/10.1029/2024EA004104' }
  },

  'offset and tilt': {
    aliases    : ['offsets and tilts'],
    definition : 'The shape SWOT’s systematic error takes across one pass, a constant shift '
               + 'for each half of the swath beside a part growing with the cross-track distance. It '
               + 'changes from pass to pass, so the gauges one pass covers share it.',
    href       : pageRoute('studies', 'satellite'),
    source     : { said: 'Dibarboure et al. 2022', url: 'https://doi.org/10.3390/rs14236070' }
  },

  residual: {
    aliases    : ['residuals'],
    definition : 'The disagreement between two readings of one water surface once both are on '
               + 'the same datum, here a SWOT pass’s water surface elevation less the gauge’s, the '
               + 'opposite sign of the source’s. It also reads as the sensor elevation the pass implies '
               + 'less the surveyed one.',
    href       : pageRoute('methods', 'comparison'),
    source     : { said: 'Fan et al. 2026', url: 'https://doi.org/10.13168/agg.2026.0026' }
  },

  'root-mean-square difference': {
    aliases    : ['root-mean-square differences', 'RMSD', 'root mean square', 'RMS'],
    definition : 'The typical size of the gap between two series, worked out by squaring every '
               + 'difference, averaging those, and taking the square root. Unlike the mean '
               + 'difference, a gap on either side adds to it rather than canceling.',
    href       : pageRoute('methods', 'comparison'),
    source     : { said: 'Lichtman et al. 2025', url: 'https://doi.org/10.1029/2024EA004104' }
  },

  'sea surface height anomaly': {
    aliases    : ['sea surface height anomalies'],
    definition : 'The sea surface height less the mean sea surface at the same place, which is the '
               + 'variable the SWOT Level 3 product maps. Adding the mean sea surface, the ocean tide, '
               + 'and the dynamic atmospheric correction back gives the total water level.',
    href       : pageRoute('data', 'swot'),
    source     : { said: 'Lichtman et al. 2025', url: 'https://doi.org/10.1029/2024EA004104' }
  },

  'sensor elevation': {
    aliases    : ['sensor elevations'],
    definition : 'The elevation of a gauge’s sensor above a datum, which a survey establishes '
               + 'today. Subtracting the distance to water from it gives the water surface elevation, so '
               + 'a gauge reports elevations only once it is known.',
    href       : pageRoute('methods', 'comparison'),
    source     : { said: 'Baranes et al. 2026', url: 'https://doi.org/10.3389/fclim.2026.1757212' }
  },

  'systematic error': {
    aliases    : ['systematic errors'],
    definition : 'An error that repeats in one shape rather than scattering at random, so '
               + 'averaging more readings leaves it in place. SWOT’s are correlated across a swath and '
               + 'along a pass, which is the shape a calibration models.',
    href       : pageRoute('studies', 'errors'),
    source     : { said: 'Dibarboure et al. 2022', url: 'https://doi.org/10.3390/rs14236070' }
  },

  'total water level': {
    aliases    : ['total water levels'],
    definition : 'The height of the water with the tide and the effect of air pressure and wind '
               + 'left in, as a gauge records it. A satellite gives it once the corrections its product '
               + 'removed are added back.',
    href       : pageRoute('methods', 'heights'),
    source     : { said: 'Lichtman et al. 2025', url: 'https://doi.org/10.1029/2024EA004104' }
  },

  'water surface elevation': {
    aliases    : ['water surface elevations'],
    definition : 'The height of the water above a datum, which is what a flood forecast needs. A '
               + 'gauge only reports one once the elevation of its own sensor is known.',
    href       : pageRoute('background', 'network'),
    source     : { said: 'Baranes et al. 2026', url: 'https://doi.org/10.3389/fclim.2026.1757212' }
  },

  'zero point': {
    aliases    : ['zero points'],
    definition : 'The one constant a set of relative measurements leaves open, since shifting '
               + 'every value by the same amount fits them equally well. Measurements tied to an outside '
               + 'standard fix it, as the anchors fix the elevations the comparison estimates.',
    href       : pageRoute('methods', 'comparison'),
    source     : { said: 'Padmanabhan et al. 2008', url: 'https://doi.org/10.1086/524677' }
  }
}
