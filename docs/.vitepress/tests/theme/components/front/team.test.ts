// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

const FRONT = vi.hoisted((): Record<string, unknown> => ({}))

/**
 * VitePress hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', () => ({ useData: () => ({ frontmatter: { value: FRONT } }) }))

import { frontPage }             from '../../../../lib/config/front-page.ts'
import { FRONT_KEY, type Front } from '../../../../lib/shared/site/content-schemas.ts'
import { Team }                  from '../../../../theme/components/front/team.ts'
import { test }                  from '../../../common/mounting.ts'

Object.assign(FRONT, frontPage(import.meta.url, ''))

describe('the team', () => {
  const team = mount(Team, { slots: { default: () => h('p', { class: 'said' }, 'Advised by a professor.') } })
  const said = FRONT[FRONT_KEY] as Front

  test('stamps every author the repository names around the disk’s rim', () => {
    expect(team.get('.tm-disk-authors').text()).toBe(said.authors.join(' · ').toUpperCase())
  })

  test('stamps the address the site publishes at under the wordmark', () => {
    expect(team.get('.tm-disk-address').text()).toBe(said.address.toUpperCase())
  })

  test('sets the section’s own words beside the disk', () => {
    expect(team.get('.tm-team-words .said').text()).toBe('Advised by a professor.')
  })

  test('lays the sheer surface under the disk and the words', () => {
    expect(team.classes()).toContain('tm-sheer')
  })
})
