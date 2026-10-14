export type Section     = (typeof SECTIONS)[number]
export type SectionSlug = Section['slug']

/**
 * Each section the site carries, under the name the navigation bar, the
 * sidebar, the reading order's rungs, and its overview's title show, with the
 * one kind of question it answers and what it holds today. The order is the
 * reading order rather than the alphabet, because the list order is the
 * navigation bar's.
 */
export const SECTIONS = [
  {
    asks  : 'Why a gauge’s reading is unusable until its sensor has been surveyed, and what a satellite '
          + 'could change',
    label : 'Gauges and Surveys',
    slug  : 'background',
    today : 'Starts from why a coastal flood forecast reaches so few Maine towns and ends on what a '
          + 'satellite could change.'
  },
  {
    asks  : 'Where each kind of data the comparison reads comes from, and what the project keeps of it '
          + 'and how it fetches it',
    label : 'Data Sources',
    slug  : 'sources',
    today : 'Opens on a table of the data the project keeps, then follows the station catalog, each '
          + 'gauge’s series, and the satellite passes back to the services that publish them.'
  },
  {
    asks  : 'How other teams have measured and worked around each place an error can enter the comparison',
    label : 'Prior Studies',
    slug  : 'related-work',
    today : 'Sets the four places an error can enter side by side, then takes each in a page of its own.'
  },
  {
    asks  : 'What the project computes from the data, the pass schedule included, and why each step is '
          + 'built the way it is',
    label : 'The Computation',
    slug  : 'methods',
    today : 'The Analysis Graph covers how a step is declared, set, recorded, and checked, and '
          + 'The Pass Schedule finds the satellite passes covering each gauge.'
  },
  {
    asks  : 'What a column, a field, an option, a task, or a color is, looked up by its name in a table '
          + 'written from its declaration',
    label : 'Tables by Name',
    slug  : 'reference',
    today : 'Sets out every subcommand, every task, each service’s records, each table the project '
          + 'keeps, and the visual identity, each table written from the declaration it describes.'
  },
  {
    asks  : 'How a reader gets from an empty directory to a machine that fetches the data and runs the '
          + 'comparison, and what a change passes before it reaches the main branch',
    label : 'Reproducing the Work',
    slug  : 'reproduce',
    today : 'Installs the toolchain, checks the machine, and saves the logins the satellite data '
          + 'needs, then sets out what a change passes before it reaches the main branch.'
  }
] as const
