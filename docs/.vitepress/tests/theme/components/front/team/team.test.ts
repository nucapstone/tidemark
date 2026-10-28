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

import authors                   from '../../../../../lib/rendered/authors.json' with { type: 'json' }
import { FRONT_PAGE }            from '../../../../../lib/shared/site/constants.ts'
import { FRONT_KEY, type Front } from '../../../../../lib/shared/site/content-schemas.ts'
import { PARTNERS, Team }        from '../../../../../theme/components/front/team/team.ts'
import { built }                 from '../../../../common/front/front.ts'
import { reloading, test }       from '../../../../common/harness/mounting.ts'
import { markdownOf }            from '../../../../common/site/pages.ts'

reloading()

Object.assign(FRONT, built().frontmatter)

describe('the team', () => {
  const team = mount(Team, { slots: { default: () => h('p', { class: 'said' }, 'Advised by a professor.') } })
  const said = FRONT[FRONT_KEY] as Front

  test('links every author the citation names round the disk’s rim, in its order, to their profile', () => {
    expect(team.findAll('.tm-disk-author')
      .map(link => [link.attributes('href'), link.get('.tm-disk-name').text()]))
      .toStrictEqual(authors.map(author => [author.profile, author.name.toUpperCase()]))
  })

  test('stamps the address the site publishes at under the wordmark', () => {
    expect(team.get('.tm-disk-address').text()).toBe(said.address.toUpperCase())
  })

  // GitHub and the site's search read the words the partners' disks stamp, so the page keeps them.
  test('keeps the section’s own words in the page, hidden from its readers', () => {
    const words = team.get('.tm-team-words')
    expect([words.get('.said').text(), words.attributes('hidden')])
      .toStrictEqual(['Advised by a professor.', ''])
  })

  test('stamps a disk for each partner with its name, named as a screen reader reads it', () => {
    const drawn = team.findAll('.tm-team-partner svg')
    expect(drawn.map(disk => disk.attributes('aria-label'))).toStrictEqual(PARTNERS.map(one => one.label))
    expect(drawn.map(disk => disk.get('.tm-disk-partner').text()))
      .toStrictEqual(PARTNERS.map(one => one.name.join('')))
  })

  test('links each partner’s disk to the address the section’s own words link that partner by', () => {
    const [, words] = markdownOf(FRONT_PAGE).split('## The Team')
    expect(team.findAll('.tm-team-partner').map(link => link.attributes('href')))
      .toStrictEqual(PARTNERS.map(one => one.href))
    expect(PARTNERS.filter(one => !words!.includes(`](${one.href})`))).toStrictEqual([])
  })

  test('stands the disk and the partners’ disks straight over the water, on no bubble', () => {
    expect(team.findAll('.tm-bubble')).toHaveLength(0)
  })
})
