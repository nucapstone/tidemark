import { describe, expect, it } from 'vitest'

import authors        from '../../../../../lib/rendered/authors.json' with { type: 'json' }
import { FRONT_PAGE } from '../../../../../lib/shared/site/constants.ts'
import * as parties   from '../../../../../theme/components/front/team/parties.ts'
import { markdownOf } from '../../../../common/site/pages.ts'

/**
 * An author as the citation would list one giving a LinkedIn profile, under a
 * given name no drawing is filed under.
 */
const ADA = {
  given    : 'Ada',
  linkedin : 'https://www.linkedin.com/in/ada/',
  login    : 'ada',
  name     : 'Ada Lovelace',
  profile  : 'https://github.com/ada'
}

describe('the parties the team section names', () => {
  it('names every author the citation lists as a teammate, in its order, by their given name', () => {
    expect(parties.TEAMMATES.map(one => [one.called, one.name, one.login]))
      .toStrictEqual(authors.map(author => [author.given, author.name, author.login]))
  })

  it.each(authors)('strikes $name as an author of the Roux Institute, drawn in graphite', author => {
    expect(parties.teammateOf(author)).toMatchObject({
      drawing : { shows: `${author.name}, drawn in graphite` },
      label   : `${author.name}, an author`,
      place   : parties.AFFILIATION[0],
      role    : 'Author'
    })
    expect(parties.teammateOf(author).drawing?.href)
      .toMatch(new RegExp(`${author.given.toLowerCase()}\\.webp$`, 'u'))
  })

  it.each([
    { author: ADA, gives: 'both', profiles: [['github', ADA.profile], ['linkedin', ADA.linkedin]] },
    { author: { ...ADA, linkedin: undefined }, gives: 'GitHub alone', profiles: [['github', ADA.profile]] }
  ])('turns a teammate giving $gives over to the mark of each profile', ({ author, profiles }) => {
    expect(parties.teammateOf(author).profiles).toStrictEqual(profiles)
  })

  it('strikes no drawing for a teammate whose given name no drawing is filed under', () => {
    expect(parties.teammateOf(ADA).drawing).toBeUndefined()
  })

  it('names the authors first and the partners after them, the advisor ahead of the stakeholder', () => {
    expect(parties.PARTIES).toStrictEqual([...parties.TEAMMATES, ...parties.PARTNERS])
    expect(parties.PARTNERS.map(one => one.called)).toStrictEqual(['Bogden', 'Baranes'])
  })

  it('counts each side of the badge from the parties it names', () => {
    expect(parties.COUNTS)
      .toStrictEqual({ authors: parties.TEAMMATES.length, partners: parties.PARTNERS.length })
  })

  it('links each partner to the address the section’s own words link it by', () => {
    const [, words] = markdownOf(FRONT_PAGE).split('## The Team')
    expect(parties.PARTNERS.filter(one => !words!.includes(`](${one.href})`))).toStrictEqual([])
  })

  it('draws each partner as the teammates are drawn', () => {
    const drawn = parties.PARTNERS.map(one => [one.drawing?.href.endsWith('.webp'), one.drawing?.shows])
    expect(drawn).toStrictEqual(parties.PARTNERS.map(one => [true, `${one.name}, drawn in graphite`]))
  })
})

describe('the institute the stakeholder works at', () => {
  it('keeps GMRI named in the stakeholder’s label and linked in the section’s words', () => {
    const [, words] = markdownOf(FRONT_PAGE).split('## The Team')
    expect(parties.PARTNERS.find(one => one.role === 'Stakeholder')?.label).toContain('GMRI')
    expect(words).toMatch(/\[Gulf of Maine Research Institute\]\(https:\/\/[^)]+\)/u)
  })
})
