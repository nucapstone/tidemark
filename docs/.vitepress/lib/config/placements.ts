import type { Placement } from '../shared/content-schemas.ts'
import { sectionPage }    from '../shared/routes.ts'

export const FIGURE = 'TidemarkFigure'

/**
 * Which drawing sits inside which section of which page, matched on the
 * heading's own words, so renaming a section moves its drawing or fails the
 * suite.
 */
export const PLACED: Readonly<Record<string, Placement>> = {
  [sectionPage('background', 'network')] : { after: 'Distance and Survey', draw: 'identity' },
  [sectionPage('methods', 'graph')]      : { after: 'Declaring a Step',    draw: 'graph'    },
  [sectionPage('sources', 'coverage')]   : { after: 'The Two Filters',     draw: 'coast'    }
}
