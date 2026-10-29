import type { Entry } from '../shared/site/content-schemas.ts'
import { pageRoute }  from '../shared/site/routes.ts'

/**
 * The entries for each service the data comes from, which the Data overview's
 * card for a service reads beside the glossary's own use of them.
 */
export const SERVICES: Record<string, Entry> = {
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

  ERDDAP: {
    definition : 'A data server that publishes a table or a grid over the web, with the query '
               + 'written into the address. The Maine gauge network serves its water levels '
               + 'through one.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'ERDDAP documentation', url: 'https://data.neracoos.org/erddap/information.html' }
  },

  Hohonu: {
    definition : 'One of the two makers of the low-cost gauges in Maine’s network, whose '
               + 'dashboard publishes the kind of sensor at each of its stations.',
    href       : pageRoute('data', 'stations'),
    source     : { said: 'Visit Hohonu', url: 'https://www.hohonu.io/' }
  },

  'PO.DAAC': {
    aliases    : ['Physical Oceanography Distributed Active Archive Center'],
    definition : 'The NASA archive that distributes the SWOT Level 2 products, whose OPeNDAP service '
               + 'answers a fetch with the part of each pass near the gauges, a pass the '
               + 'service does not serve downloading whole first.',
    source     : { said: 'Visit PO.DAAC', url: 'https://podaac.jpl.nasa.gov/' }
  },

  USGS: {
    aliases    : ['U.S. Geological Survey'],
    definition : 'The federal survey whose gauges on the Kennebec and at Camp Ellis serve here as '
               + 'anchors, each publishing its gage height through the USGS Water Data API above a '
               + 'gage datum it ties to NAVD 88.',
    href       : pageRoute('data', 'series'),
    source     : { said: 'Visit the USGS Water Data API', url: 'https://api.waterdata.usgs.gov/' }
  }
}
