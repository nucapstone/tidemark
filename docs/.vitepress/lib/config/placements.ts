import type { Opening, Placement } from '../shared/site/content-schemas.ts'
import { FRONT_PAGE }              from '../shared/site/constants.ts'
import { sectionPage }             from '../shared/site/routes.ts'

export const FIGURE   = 'TidemarkFigure'
/**
 * The widgets the identity page sets, each over the region `docs:render`
 * writes under its name, so a region's tables and its widget share one name.
 */
export const IDENTITY = [
  'palette', 'roles', 'series', 'faces', 'emblems', 'title'
] as const satisfies readonly Opening[]
/**
 * Which drawings sit inside which sections of which page, matched on the
 * heading's own words, or over which region, matched on the name its markers
 * carry, so renaming a section or a region moves its drawing or fails the
 * suite. Two drawings in one section follow each other in the order listed.
 */
export const PLACED: Readonly<Record<string, readonly Placement[]>> = {
  [sectionPage('reference', 'commands')] : [{ after: 'Running a Subcommand', draw: 'command-line' }],
  [sectionPage('reference', 'identity')] : IDENTITY.map(name => ({ draw: name, region: `identity-${name}` })),
  [sectionPage('sources', 'coverage')]   : [{ after: 'The Two Filters', draw: 'coast' }],
  [sectionPage('sources', 'index')]      : [{ draw: 'clone', region: 'holdings' }],
  [sectionPage('sources', 'series')]     : [{ after: 'What a Gauge Keeps', draw: 'lanes', wraps: true }],
  [sectionPage('sources', 'stations')]   : [{ after: 'The Columns', draw: 'catalog' }],

  [sectionPage('background', 'network')]: [
    { after: 'Distance and Survey',   draw: 'identity' },
    { after: 'Distance and Survey',   draw: 'cadence'  },
    { after: 'The Height From Orbit', draw: 'anchors'  }
  ],

  [sectionPage('methods', 'graph')]: [
    { after: 'Declaring a Step',    draw: 'graph'    },
    { after: 'Checking Each Table', draw: 'promises' }
  ],

  [sectionPage('methods', 'schedule')]: [
    { draw: 'calendar', region: 'schedule-looks'                       },
    { draw: 'ring',     region: 'schedule-sides', rests: 'network_map' }
  ],

  [sectionPage('reference', 'tables')]: [
    { after: 'The Data Tables', draw: 'keyed' },
    { draw: 'flags', region: 'flags' }
  ],

  [FRONT_PAGE]: [
    { after: 'The Network',   draw: 'cycle',         rests: 'network_cycle' },
    { after: 'Reading Order', draw: 'reading-order'                         },
    { after: 'The Data',      draw: 'inputs',        wraps: true            },
    { after: 'The Team',      draw: 'team',          wraps: true            }
  ]
}
