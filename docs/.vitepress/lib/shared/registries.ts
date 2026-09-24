export type Section     = (typeof SECTIONS)[number]
export type SectionSlug = Section['slug']

/**
 * Each section the site carries, with the one kind of question it answers and
 * what it holds today. The order is the reading order rather than the
 * alphabet, because the list order is the navigation bar's.
 */
export const SECTIONS = [
  {
    asks  : 'Why a gauge’s reading is unusable until its sensor has been surveyed, and what a satellite '
          + 'could change',
    label : 'Background',
    slug  : 'background',
    today : 'Starts from why a coastal flood forecast reaches so few Maine towns and ends on what a '
          + 'satellite could change.'
  },
  {
    asks  : 'Which service publishes an input the comparison reads, and what that service leaves '
          + 'unanswered',
    label : 'Sources',
    slug  : 'sources',
    today : 'The station catalog is the input these pages take today, and the satellite passes and the '
          + 'gauge records join as their fetches land.'
  },
  {
    asks  : 'How other teams have measured and worked around each place an error can enter the comparison',
    label : 'Related Work',
    slug  : 'related-work',
    today : 'Sets the four places an error can enter side by side, then takes each in a page of its own.'
  },
  {
    asks  : 'How the comparison is computed, and why each part of it is built the way it is',
    label : 'Methods',
    slug  : 'methods',
    today : 'The Analysis Graph covers declaring a step, the cache between runs, every setting declared '
          + 'once, the record of each run, and checking each table.'
  },
  {
    asks  : 'What each service’s response carries, field by field',
    label : 'Reference',
    slug  : 'reference',
    today : 'Every field and column table here is written by the package rather than by hand.'
  },
  {
    asks  : 'How to get from an empty directory to a machine ready to fetch the data',
    label : 'Reproduce',
    slug  : 'reproduce',
    today : 'Installs the toolchain, checks the machine, and saves the one login the satellite data needs. '
          + 'The fetches join as they land.'
  }
] as const
