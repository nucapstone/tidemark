// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h }                      from 'vue'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

vi.hoisted(() => vi.resetModules())

/**
 * VitePress hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({ frontmatter: { value: site.frontmatter } })
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { Credits }            from '../../../../../docs/.vitepress/theme/components/credits/credits.tsx'
import { Seals }              from '../../../../../docs/.vitepress/theme/components/credits/seals.tsx'
import { Wall }               from '../../../../../docs/.vitepress/theme/components/credits/wall.tsx'
import { credited, overview } from '../../../common/front/front.ts'
import { test }               from '../../../common/harness/mounting.ts'

Object.assign(site.frontmatter, overview)

/**
 * The widget on the page itself, over the list of notices and the offer its
 * region holds.
 */
const placed = (): VueWrapper => mount(Credits, {
  attachTo : document.body,
  slots    : { default: () => [h('ul', [h('li', 'Every notice.')]), h('p', 'The offer.')] }
})

describe('the Credits', () => {
  test('opens on the seals of the sources whose licenses require their credit', () => {
    expect(placed().getComponent(Seals).props('sealed')).toStrictEqual(credited.seals)
  })

  test('sets every other source on the wall of its kinds', () => {
    expect(placed().getComponent(Wall).props())
      .toStrictEqual({ kinds: credited.kinds, sources: credited.sources })
  })

  test('closes the card on the offer and the link to the license notices', () => {
    const closing = placed().get('figcaption')
    expect([closing.get('p').text(), closing.get('a').attributes('href')]).toStrictEqual(['The offer.', '/CREDITS.md'])
  })

  test('folds every source’s notice beneath the card', () => {
    expect(placed().get('details').text()).toContain('Every notice.')
  })
})
