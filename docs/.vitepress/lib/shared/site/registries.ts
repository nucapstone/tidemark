export type Section     = (typeof SECTIONS)[number]
export type SectionSlug = Section['slug']

/**
 * Each section the site carries, under the one word the navigation bar, the
 * sidebar, and its overview's title show, as does its rung on the front page's
 * First Soundings where the staff stands it, which is also the folder its pages
 * sit in, with the one kind of question it answers and what it holds today.
 * The order is the reading order rather than the alphabet, because the list
 * order is the navigation bar's.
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
    asks  : 'Where each kind of data the comparison reads comes from, how the project fetches and keeps it, '
          + 'and what each column it keeps holds',
    label : 'Data',
    slug  : 'data',
    today : 'Opens on the lengths the comparison reads and a table of the data the project keeps, then '
          + 'follows the station catalog, each gauge’s series, and the satellite passes from the service '
          + 'that publishes each to the table it becomes, and closes on the records each service answers in.'
  },
  {
    asks  : 'How other teams have measured and worked around each place an error can enter the comparison',
    label : 'Studies',
    slug  : 'studies',
    today : 'Sets the four places an error can enter side by side, then takes each in a page of its own.'
  },
  {
    asks  : 'What the project computes from the data, the pass schedule included, and why each step is '
          + 'built the way it is',
    label : 'Methods',
    slug  : 'methods',
    today : 'The Analysis Graph covers how a step is declared, which gauges its first steps hold as anchors '
          + 'and as targets, and how a run is set, recorded, and checked, and The Pass Schedule finds the '
          + 'satellite passes covering each gauge.'
  },
  {
    asks  : 'How far SWOT sits from each gauge on NAVD 88, how widely its errors spread, and where the level a gauge publishes sets its residuals far from zero',
    label : 'Findings',
    slug  : 'findings',
    today : 'Answers the project’s question and names what the answer cannot show, lists the passes covering '
          + 'each gauge, sets every gauge’s offset beside the median anchor offset, traces one gauge and one pass '
          + 'from the satellite to the residual, measures how widely the errors spread under each condition, and '
          + 'checks the tide fit against the constants NOAA publishes.'
  },
  {
    asks  : 'How a reader gets from an empty directory to a machine that fetches the data and runs the '
          + 'comparison, and what a change passes before it reaches the main branch',
    label : 'Reproduce',
    slug  : 'reproduce',
    today : 'Installs the toolchain, checks the machine, and saves the logins the satellite data needs, '
          + 'then sets out every subcommand, every task, and what a change passes before it reaches the '
          + 'main branch.'
  },
  {
    asks  : 'Which colors, faces, and marks the site and its charts set, and where each one belongs',
    label : 'Identity',
    slug  : 'identity',
    today : 'Sets out every color the palette declares, the faces the site sets, and which '
          + 'mark belongs where, each table written from the declaration it describes.'
  }
] as const
