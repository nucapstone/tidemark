// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

const FRONT = vi.hoisted((): Record<string, unknown> => ({}))

vi.hoisted(() => vi.resetModules())

/**
 * VitePress hands a component the page's data only inside a running site, so
 * the mock gives it the front page's, keeping the renderer the page is built
 * with.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({ frontmatter: { value: FRONT } })
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { NAMED }                 from '../../../../../../docs/.vitepress/lib/shared/front/team/schemas.ts'
import { SIDES, Stage }          from '../../../../../../docs/.vitepress/lib/shared/front/team/stage.ts'
import { FRONT_KEY, type Front } from '../../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import * as parties              from '../../../../../../docs/.vitepress/theme/components/front/team/parties.ts'
import { Team }                  from '../../../../../../docs/.vitepress/theme/components/front/team/team.tsx'
import { built }                 from '../../../../common/front/front.ts'
import { overfineOn, test }      from '../../../../common/harness/mounting.ts'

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
 * The root of each teammate's coin turned over, which names the profiles its
 * marks link to.
 */
const BACKS = "svg[aria-label$='profiles']"
/**
 * Each partner's coin, a link of its own beside the marks a turned coin links.
 */
const COINS = 'li a:not(.tr-disk-link)'

/**
 * The team section mounted with its own words in its slot.
 */
const mounted = () =>
  mount(Team, { slots: { default: () => h('p', { class: 'said' }, 'Advised by a professor.') } })

describe('a teammate’s coin', () => {
  test('hides each face from behind and sets the back face turned, so the coin turns over onto its back', () => {
    const turning  = mounted().findAll('.transform-3d .transform-3d')
    const carrying = (name: string): boolean[][] =>
      turning.map(turn => [...turn.element.children].map(face => face.classList.contains(name)))
    expect(carrying('backface-hidden')).toStrictEqual(parties.TEAMMATES.map(() => [true, true]))
    expect(carrying('rotate-y-180')).toStrictEqual(parties.TEAMMATES.map(() => [false, true]))
  })
})

describe('the team’s badge', () => {
  test('stamps the address the site publishes at under the badge’s wordmark', () => {
    expect(mounted().get('.tr-disk-address').text()).toBe(SAID.address.toUpperCase())
  })

  // GitHub and the site's search read the section's own words, so the page keeps them.
  test('keeps the section’s own words in the page, hidden from its readers', () => {
    const words = mounted().get('div[hidden]')
    expect([words.get('.said').text(), words.attributes('hidden')])
      .toStrictEqual(['Advised by a professor.', ''])
  })

  test('readies a reading of the badge’s rim for the rest and for each party', () => {
    expect(mounted().findAll('[data-say]').map(reading => reading.attributes('data-say')))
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
    const faces = mounted().findAll(`svg.tr-disk:not(${BACKS}) .tr-disk-name`)
    expect(faces.map(name => name.text())).toStrictEqual([
      ...parties.TEAMMATES.map(one => one.name.toUpperCase()), 'PROFESSOR BOGDEN', 'DR. BARANES'
    ])
  })

  test.for(SIDES)('keeps the %s’ coins inert behind the badge until their column brings them out', side => {
    expect(mounted().get(`ul[aria-label='The ${side}']`).attributes('inert')).toBe('')
  })

  test('links each partner’s coin to its page, off the site, named as a screen reader reads it', () => {
    const coins = mounted().findAll(COINS)
    expect(coins.map(coin => ['href', 'aria-label', 'target'].map(name => coin.attributes(name))))
      .toStrictEqual(parties.PARTNERS.map(one => [one.href, one.label, '_blank']))
  })

  test('turns each teammate’s coin over to a mark linking to their GitHub profile', () => {
    const linked = mounted().findAll(BACKS)
      .map(back => back.findAll('.tr-disk-link')
        .map(link => [link.attributes('href'), link.attributes('aria-label')]))
    expect(linked).toStrictEqual(parties.TEAMMATES.map(one => one.profiles
      .map(([service, href]) => [href, `${one.name} on ${NAMED[service]}`])))
  })

})

describe('the team’s drawings and marks', () => {
  test('strikes each mark from the glyph the page’s data carries for its service', () => {
    const glyph = mounted().get("[data-service='github'] .tr-disk-glyph")
    expect([glyph.get('path').attributes('d'), glyph.attributes('viewBox')]).toStrictEqual([
      / d="(?<d>[^"]+)"/u.exec(SAID.glyphs.github.body)!.groups!.d,
      `0 0 ${SAID.glyphs.github.width} ${SAID.glyphs.github.height}`
    ])
  })

  test('draws every party with a drawing on its coin’s face, named for who or what it shows', () => {
    const drawn = parties.PARTIES.filter(party => party.drawing)
    const named = mounted().findAll('image')
      .map(image => image.attributes('aria-label'))
    expect(named).toStrictEqual(drawn.map(party => party.drawing!.shows))
  })

  test('brings a trio out from its column and reads out the party held on the badge’s rim', async () => {
    const team = mounted()
    await team.get("button[aria-label^='The partners:']").trigger('click')
    const [root, trio] = [team.get('[data-open]'), team.get("ul[aria-label='The partners']")]
    expect([root.attributes('data-open'), trio.attributes('inert')]).toStrictEqual(['partners', undefined])
    const shown = (): (string | undefined)[] => team.findAll('[data-say][data-shown]')
      .map(reading => reading.attributes('data-say'))
    expect(shown()).toStrictEqual(['rest'])
    const held = team.findAll('li')[4]!
    await held.trigger('focusin')
    expect([root.attributes('data-said'), held.attributes('data-held'), shown()])
      .toStrictEqual(['4', '', ['4']])
  })

  test('eases every party but the one the badge reads out back, and none while the badge rests', async () => {
    const team    = mounted()
    const dimmed  = (): number => team.findAll('li[data-dimmed]').length
    const resting = dimmed()
    await team.findAll('li')[1]!.trigger('focusin')
    expect([resting, dimmed(), team.findAll('li')[1]!.attributes()]).toMatchObject([
      0, parties.PARTIES.length - 1, { 'data-held': '' }
    ])
    expect(team.findAll('li')[1]!.attributes()).not.toHaveProperty('data-dimmed')
  })

  test('lifts a held teammate’s coin and turns it over in two quarter turns, a beat apart', async () => {
    const team = mounted()
    await team.findAll('li')[0]!.trigger('focusin')
    const [flip, turn] = [team.get<HTMLElement>('li [style*=rotate]'), team.get<HTMLElement>('li [style*=rotate] > div')]
    expect([flip.element.style.rotate, flip.element.style.scale, turn.element.style.rotate])
      .toStrictEqual(['y 90deg', 'var(--tm-lifted)', 'y 90deg'])
    expect(turn.element.style.transition).toContain('var(--tm-pause-beat)')
  })
})

describe('a side dealt out after a swap', () => {
  test('deals a side out after a swap only when it swaps in for the other', async () => {
    const team  = mounted()
    const dealt = (side: string): string => team.get<HTMLElement>(`ul[aria-label='The ${side}'] > li`).element.style.transition
    await team.get("button[aria-label^='The partners:']").trigger('click')
    expect(dealt('partners')).not.toContain('var(--tm-pause-swap)')
    await team.get("button[aria-label^='The authors:']").trigger('click')
    expect(dealt('authors')).toContain('var(--tm-pause-swap)')
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(mounted())).toStrictEqual([])
  })
})
