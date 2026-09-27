import type { Placement } from '../shared/content-schemas.ts'
import { FRONT_PAGE }     from '../shared/constants.ts'
import { sectionPage }    from '../shared/routes.ts'

export const FIGURE = 'TidemarkFigure'
/**
 * Which drawings sit inside which sections of which page, matched on the
 * heading's own words, so renaming a section moves its drawing or fails the
 * suite. Two drawings in one section follow each other in the order listed.
 */
export const PLACED: Readonly<Record<string, readonly Placement[]>> = {
  [sectionPage('methods', 'graph')]      : [{ after: 'Declaring a Step', draw: 'graph' }],
  [sectionPage('reference', 'commands')] : [{ after: 'Running a Subcommand', draw: 'command-line' }],
  [sectionPage('sources', 'coverage')]   : [{ after: 'The Two Filters', draw: 'coast' }],

  [sectionPage('background', 'network')]: [
    { after: 'Distance and Survey',   draw: 'identity' },
    { after: 'Distance and Survey',   draw: 'cadence'  },
    { after: 'The Height From Orbit', draw: 'anchors'  }
  ],

  [FRONT_PAGE]: [
    { after: 'Reading Order', draw: 'reading-order'             },
    { after: 'The Data',      draw: 'inputs',        wraps: true },
    { after: 'The Team',      draw: 'team',          wraps: true }
  ]
}
