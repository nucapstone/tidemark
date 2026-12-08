import { badge }         from '../../../../docs/.vitepress/lib/shared/front/team/badge.ts'
import { face, reverse } from '../../../../docs/.vitepress/lib/shared/front/team/disk.ts'
import { NAMED }         from '../../../../docs/.vitepress/lib/shared/front/team/schemas.ts'
import * as parties      from '../../../../docs/.vitepress/theme/components/front/team/parties.ts'

/**
 * The team section's drawings, meaning the badge, every party's coin face up,
 * a coin for a party with no drawing yet, and each teammate's coin turned
 * over, its marks struck from one stand-in glyph, since a glyph carries no
 * mark of its own.
 */
export function teamed(): string[] {
  const glyph  = { body: '<path d="M0 0h24v24H0z"/>', height: 24, width: 24 }
  const glyphs = Object.fromEntries(Object.keys(NAMED).map(service => [service, glyph])) as Record<
    keyof typeof NAMED,
    typeof glyph
  >
  return [
    badge({ address: 'tidemark.fyi', affiliation: parties.AFFILIATION, parties: parties.PARTIES }),
    ...parties.PARTIES.map((party, at) => face(party, `c${at}`)),
    face({ ...parties.PARTIES[0]!, drawing: undefined }, 'c-bare'),
    ...parties.TEAMMATES.map((teammate, at) => reverse(teammate, glyphs, `b${at}`))
  ]
}
