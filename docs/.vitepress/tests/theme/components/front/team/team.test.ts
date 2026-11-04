// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

const FRONT = vi.hoisted((): Record<string, unknown> => ({}))

/**
 * VitePress hands a component the page's data only inside a running site, so
 * the mock gives it the front page's, keeping the renderer the page is built
 * with.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({ frontmatter: { value: FRONT } })
}))

import { NAMED }                 from '../../../../../lib/shared/front/team/schemas.ts'
import { SIDES, Stage }          from '../../../../../lib/shared/front/team/stage.ts'
import { FRONT_KEY, type Front } from '../../../../../lib/shared/site/content-schemas.ts'
import * as parties              from '../../../../../theme/components/front/team/parties.ts'
import { Team }                  from '../../../../../theme/components/front/team/team.ts'
import { built }                 from '../../../../common/front/front.ts'
import { reloading, test }       from '../../../../common/harness/mounting.ts'

reloading()

Object.assign(FRONT, built().frontmatter)

/**
 * What the front page's own sections read from the repository.
 */
const SAID = FRONT[FRONT_KEY] as Front
/**
 * Where the section stands each party, for as many as each side brings out.
 */
const STAGE = new Stage(parties.COUNTS)

/**
 * The team section mounted with its own words in its slot.
 */
const mounted = () =>
  mount(Team, { slots: { default: () => h('p', { class: 'said' }, 'Advised by a professor.') } })

describe('the team’s badge', () => {
  test('stamps the address the site publishes at under the badge’s wordmark', () => {
    expect(mounted().get('.tm-team-badge .tm-disk-address').text()).toBe(SAID.address.toUpperCase())
  })

  // GitHub and the site's search read the section's own words, so the page keeps them.
  test('keeps the section’s own words in the page, hidden from its readers', () => {
    const words = mounted().get('.tm-team-words')
    expect([words.get('.said').text(), words.attributes('hidden')])
      .toStrictEqual(['Advised by a professor.', ''])
  })

  test('readies a reading of the badge’s rim for the rest and for each party', () => {
    expect(mounted().findAll('.tm-team-badge [data-say]').map(reading => reading.attributes('data-say')))
      .toStrictEqual(['rest', ...parties.PARTIES.map((_, at) => String(at))])
  })

})

describe('the team’s columns and coins', () => {
  test.for(SIDES)('calls the %s’ names in a column over the badge, a button named for the side and the names it shows', side => {
    const column = mounted().get(`button[aria-label^='The ${side}:']`)
    expect([column.attributes('aria-label')?.toLowerCase(), column.attributes('aria-expanded'), column.attributes('type')])
      .toStrictEqual([`the ${side}: ${column.get('svg').text().toLowerCase()}`, 'false', 'button'])
    expect(column.findAll('text').map(name => name.text()))
      .toStrictEqual(STAGE.membersOf(side).map(at => parties.PARTIES[at]!.called.toUpperCase()))
  })

  test('strikes five coins, the authors in the citation’s order, then the advisor and stakeholder', () => {
    const faces = mounted().findAll('.tm-team-front .tm-disk-name, .tm-team-coin .tm-disk-name')
    expect(faces.map(name => name.text())).toStrictEqual([
      ...parties.TEAMMATES.map(one => one.name.toUpperCase()), 'PROFESSOR BOGDEN', 'DR. BARANES'
    ])
  })

  test.for(SIDES)('keeps the %s’ coins inert behind the badge until their column brings them out', side => {
    expect(mounted().get(`ul[aria-label='The ${side}']`).attributes('inert')).toBe('')
  })

  test('links each partner’s coin to its page, off the site, named as a screen reader reads it', () => {
    const coins = mounted().findAll('.tm-team-coin')
    expect(coins.map(coin => ['href', 'aria-label', 'target'].map(name => coin.attributes(name))))
      .toStrictEqual(parties.PARTNERS.map(one => [one.href, one.label, '_blank']))
  })

  test('turns each teammate’s coin over to a mark linking to their GitHub profile', () => {
    const linked = mounted().findAll('.tm-team-back')
      .map(back => back.findAll('.tm-disk-link')
        .map(link => [link.attributes('href'), link.attributes('aria-label')]))
    expect(linked).toStrictEqual(parties.TEAMMATES.map(one => one.profiles
      .map(([service, href]) => [href, `${one.name} on ${NAMED[service]}`])))
  })

})

describe('the team’s drawings and marks', () => {
  test('strikes each mark from the glyph the page’s data carries for its service', () => {
    const glyph = mounted().get(".tm-team-back [data-service='github'] .tm-disk-glyph")
    expect([glyph.get('path').attributes('d'), glyph.attributes('viewBox')]).toStrictEqual([
      / d="(?<d>[^"]+)"/u.exec(SAID.glyphs.github.body)!.groups!.d,
      `0 0 ${SAID.glyphs.github.width} ${SAID.glyphs.github.height}`
    ])
  })

  test('draws every party with a drawing on its coin’s face, named for who or what it shows', () => {
    const drawn = parties.PARTIES.filter(party => party.drawing)
    const named = mounted().findAll('.tm-team-front image, .tm-team-coin image')
      .map(image => image.attributes('aria-label'))
    expect(named).toStrictEqual(drawn.map(party => party.drawing!.shows))
  })

  test('brings a trio out from its column and reads out the party held on the badge’s rim', async () => {
    const team = mounted()
    await team.get("button[aria-label^='The partners:']").trigger('click')
    const [root, trio] = [team.get('.tm-team'), team.get("ul[aria-label='The partners']")]
    expect([root.attributes('data-open'), trio.attributes('inert')]).toStrictEqual(['partners', undefined])
    const shown = (): (string | undefined)[] => team.findAll('.tm-team-badge [data-shown]')
      .map(reading => reading.attributes('data-say'))
    expect(shown()).toStrictEqual(['rest'])
    const held = team.findAll('.tm-team-member')[4]!
    await held.trigger('focusin')
    expect([root.attributes('data-said'), held.attributes('data-held'), shown()])
      .toStrictEqual(['4', '', ['4']])
  })
})
