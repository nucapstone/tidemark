// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { nextTick }             from 'vue'

import { FLIGHT }               from '../../../../../docs/.vitepress/lib/shared/orbit/schemas.ts'
import { SECTIONS }             from '../../../../../docs/.vitepress/lib/shared/site/registries.ts'
import * as routes              from '../../../../../docs/.vitepress/lib/shared/site/routes.ts'
import { NotFound }             from '../../../../../docs/.vitepress/theme/components/orbit/not-found.tsx'
import { OrbitPlate }           from '../../../../../docs/.vitepress/theme/components/orbit/orbit.tsx'
import { asking, frames, test } from '../../../common/harness/mounting.ts'
import { PAGES }                from '../../../common/site/pages.ts'

/**
 * A section the registry might gain later, which no page answers to.
 */
const ADDED = { asks: 'What a section added later answers', label: 'Later', slug: 'later' }
const BASE  = vi.hoisted(() => '/under')

vi.hoisted(() => vi.resetModules())

/**
 * VitePress resolves this against the site's own base only inside a build.
 */
vi.mock('vitepress', () => ({ withBase: (path: string) => `${BASE}${path}` }))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.doUnmock('../../../../../docs/.vitepress/lib/shared/site/registries.ts')
  vi.resetModules()
})

/**
 * The page as a reader meets it, on a page whose reader prefers reduced motion,
 * so the pass reads whichever station they choose at once.
 */
const page = async () => {
  await asking('reduce')
  const shown = mount(NotFound, { attachTo: document.body })
  const card  = () => shown.get('[data-kind]')

  return {
    card   : card,
    choose : async (index: number) => { await shown.get(`[data-station="${index}"]`).trigger('click') },
    shown  : shown
  }
}

/**
 * Whether a page the site builds sits in one of the sections the registry
 * declares.
 */
const sectioned = (file: string): boolean => SECTIONS.some(({ slug }) => file.startsWith(`${slug}/`))

describe('the page a reader meets at an address the site carries no page for', () => {
  test('sets the whole page inside its main landmark', async () => {
    const { shown } = await page()
    expect(shown.element.tagName).toBe('MAIN')
  })

  test('says plainly that the site has no page at the address', async () => {
    const { shown } = await page()
    expect(shown.get('h1').text()).toBe('Page Not Found')
    expect(shown.get('h1 + p').text()).toMatch(/^This site has no page at the address you reached\./u)
  })

  test('asks a reader to choose a number before the pass has read anything', async () => {
    const { card } = await page()
    expect(card().attributes('data-kind')).toBe('idle')
    expect(card().get('strong').text()).toBe('Choose a number')
  })

  test.for(SECTIONS.map(({ asks, label, slug }, index) => ({ asks, index, label, slug })))(
    'names $label once the pass reads its station, and leads to it beside what it answers',
    async ({ asks, index, label, slug }) => {
      const { card, choose } = await page()
      await choose(index)
      expect(card().get('span').text()).toBe(`${index + 1}`)
      expect(card().get('a').text()).toBe(`${label} →`)
      expect(card().get('p').text()).toBe(asks)
      expect(card().get('a').attributes('href')).toBe(`${BASE}${routes.sectionRoute(slug)}`)
      expect(card().get('a').attributes()).toHaveProperty('data-water')
    })

  test('says the pass never reads this address once a lap ends on it', async () => {
    const { card, shown } = await page()
    shown.getComponent(OrbitPlate).vm.$emit('read', 'here')
    await nextTick()
    expect(card().attributes('data-kind')).toBe('miss')
    expect(card().get('strong').text()).toBe('This address')
  })

})

describe('a reader on the page', () => {
  test('keeps the section they reached on the card while the page shows their focus', async () => {
    const shown = mount(NotFound, { attachTo: document.body })
    await shown.get('[data-station="2"]').trigger('click')
    frames(2)
    await nextTick()
    const link = shown.get<HTMLElement>('[data-kind] a')
    link.element.focus()
    await nextTick()
    frames(FLIGHT.hold + 5)
    await nextTick()
    expect(shown.get('[data-kind] a').text()).toBe(`${SECTIONS[2]!.label} →`)
    expect(document.activeElement).toBe(link.element)
  })

  test('lets the craft carry on from a station they clicked once its hold runs out', async () => {
    const shown   = mount(NotFound, { attachTo: document.body })
    const station = shown.get<SVGElement>('[data-station="2"]')
    // A click leaves its focus on the station unshown, which happy-dom cannot tell from a key's.
    vi.spyOn(station.element, 'matches').mockReturnValue(false)
    station.element.focus()
    await station.trigger('click')
    frames(FLIGHT.hold + FLIGHT.lap / 4)
    await nextTick()
    expect(shown.get('[data-kind] a').text()).toBe(`${SECTIONS[3]!.label} →`)
    expect(shown.get('[data-kind]').attributes('aria-live')).toBe('off')
    expect(document.activeElement).toBe(station.element)
  })

  test('hears the card only while the page shows their focus', async () => {
    const shown = mount(NotFound, { attachTo: document.body })
    const live  = () => shown.get('[data-kind]').attributes('aria-live')
    const home  = shown.findAll<HTMLElement>('a').find(link => link.text() === 'the front page')!.element
    const heard = [live()]
    home.focus()
    await nextTick()
    heard.push(live())
    home.blur()
    await nextTick()
    expect([...heard, live()]).toStrictEqual(['off', 'polite', 'off'])
  })
})

describe('the links the page carries', () => {
  test('leads back to the front page', async () => {
    const { shown } = await page()
    const home = shown.findAll('a').find(one => one.text() === 'the front page')!
    expect(home.attributes('href')).toBe(`${BASE}/`)
    expect('/').toLeadToAPage()
  })

  // The build checks Markdown links alone, and `404.html` ships an empty app root, so neither link
  // check reads these.
  test.for(SECTIONS.map(({ slug }) => routes.sectionRoute(slug)))('links %s to a page that exists', route => {
    expect(route).toLeadToAPage()
  })

  test('holds its links to a check that refuses an address the site carries no page for', () => {
    expect(`/${ADDED.slug}/`).not.toLeadToAPage()
  })

})

describe('the sections the page stands on the orbit', () => {
  test('stands a station for a section the registry gains later, with no edit to the page', async () => {
    vi.doMock('../../../../../docs/.vitepress/lib/shared/site/registries.ts', async original =>
      ({ SECTIONS: [...(await original<{ SECTIONS: readonly object[] }>()).SECTIONS, ADDED] }))
    vi.resetModules()
    const later = mount((await import('../../../../../docs/.vitepress/theme/components/orbit/not-found.tsx')).NotFound)
    expect(later.findAll('[data-station]').at(-1)!.attributes('aria-label'))
      .toBe(`${SECTIONS.length + 1}, ${ADDED.label}`)
    vi.doUnmock('../../../../../docs/.vitepress/lib/shared/site/registries.ts')
  })

  test('stands by what it says of the sections, that they hold every other page the site has', async () => {
    const { shown } = await page()
    expect(shown.text())
      .toContain('Every page on the site but the front page sits in one of the sections on the orbit')
    expect(PAGES.filter(file => !sectioned(file))).toStrictEqual([routes.fileOf('/')])
  })
})
