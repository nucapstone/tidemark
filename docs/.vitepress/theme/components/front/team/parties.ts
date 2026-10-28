import baranes from '../../../../../assets/team/baranes.webp'
import bogden  from '../../../../../assets/team/bogden.webp'
import emma    from '../../../../../assets/team/emma.webp'
import james   from '../../../../../assets/team/james.webp'
import kaylee  from '../../../../../assets/team/kaylee.webp'
import wharf   from '../../../../../assets/team/wharf.webp'

import authors from '../../../../lib/rendered/authors.json' with { type: 'json' }

import type * as disk from '../../../../lib/shared/front/team/disk.ts'

/**
 * One author the citation names, as `docs:render` writes them for the site,
 * by their given name, their GitHub login, and their name beside the address
 * of their GitHub profile, and of their LinkedIn profile where they give one.
 */
export interface Author {
  given     : string
  login     : string
  name      : string
  profile   : string
  linkedin? : string
}

/**
 * A partner the team works with, beside the address its coin links to.
 */
export type Partner = disk.Party & { href: string }

/**
 * The affiliation the badge's rim reads over the top and along the foot while
 * no party is held, the first of which is the place each author's coin names.
 */
export const AFFILIATION = ['Roux Institute', 'Northeastern University'] as const
/**
 * Each teammate's drawing, under their given name.
 */
const DRAWN: Readonly<Record<string, string>> = { emma, james, kaylee }
/**
 * Each partner the team works with, beside the address its coin links to,
 * which the section's words link the partner by as well.
 */
export const PARTNERS: readonly Partner[] = [
  {
    called  : 'Bogden',
    drawing : { href: bogden, shows: 'Professor Bogden, drawn in graphite' },
    href    : 'https://www.khoury.northeastern.edu/people/philip-bogden/',
    label   : 'Professor Bogden, the advisor, at Northeastern University’s Roux Institute',
    name    : 'Professor Bogden',
    place   : AFFILIATION[0],
    role    : 'Advisor'
  },
  {
    called  : 'GMRI',
    href    : 'https://gmri.org/',
    label   : 'The Gulf of Maine Research Institute, which runs the low-cost gauge network with NERACOOS',
    name    : 'GMRI',
    place   : 'With NERACOOS',
    role    : 'Gauge network',
    drawing : {
      href  : wharf,
      shows : 'A wharf on its pilings in a harbor, a boat moored at its end, drawn in graphite'
    }
  },
  {
    called  : 'Baranes',
    drawing : { href: baranes, shows: 'Dr. Baranes, drawn in graphite' },
    href    : 'https://www.researchgate.net/profile/Hannah-Baranes',
    label   : 'Dr. Baranes, the project’s stakeholder, of the Coastal Dynamics Lab at GMRI, which holds '
            + 'the surveyed sensor elevations and shares them',
    name    : 'Dr. Baranes',
    place   : 'Coastal Dynamics Lab',
    role    : 'Stakeholder'
  }
]
/**
 * Each author the citation names as a teammate, in its order.
 */
export const TEAMMATES: readonly disk.Teammate[] = (authors as readonly Author[]).map(teammateOf)
/**
 * Every party the section names, the authors first, in the order each trio
 * comes out.
 */
export const PARTIES: readonly (Partner | disk.Teammate)[] = [...TEAMMATES, ...PARTNERS]

/**
 * The teammate `author` stands for, struck with their drawing where one
 * stands, under the words naming who it shows, and turning over to the marks
 * of their GitHub profile, and of their LinkedIn profile where they give one.
 */
export function teammateOf(author: Author): disk.Teammate {
  const href                 = DRAWN[author.given.toLowerCase()]
  const github: disk.Profile = ['github', author.profile]
  return {
    called   : author.given,
    drawing  : href ? { href, shows: `${author.name}, drawn in graphite` } : undefined,
    label    : `${author.name}, an author`,
    login    : author.login,
    name     : author.name,
    place    : AFFILIATION[0],
    profiles : author.linkedin ? [github, ['linkedin', author.linkedin]] : [github],
    role     : 'Author'
  }
}
