// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { defineComponent }      from 'vue'

vi.hoisted(() => vi.resetModules())

/**
 * VitePress hands the install's terminal the reader's scheme and the releases
 * a replay rebuilds only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({ isDark: { value: false }, theme: { value: { replayable: [{ tag: '1.3.0' }] } } })
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

import { SOUNDED, type SectionPage, type SoundedSlug } from '../../../../../../docs/.vitepress/lib/shared/front/plate/schemas.ts'
import { type Held, LIVE }                             from '../../../../../../docs/.vitepress/theme/components/front/first-soundings/live.tsx'
import { test }                                        from '../../../../common/harness/mounting.ts'
import { markdownOf }                                  from '../../../../common/site/pages.ts'

const OPENER: SectionPage = { link: '/section/page', minutes: 3, title: 'The Page' }

/**
 * A section's feature mounted as the window shows it, beside every place its
 * use has led, once its own module has loaded.
 */
async function used(slug: SoundedSlug, shown = true) {
  const held: Held[] = []
  const live         = mount(defineComponent({ setup: () => () => LIVE[slug].view(OPENER, shown, now => { held.push(now) }) }), {
    attachTo: document.body
  })
  await vi.dynamicImportSettled()
  await flushPromises()
  return { held, live }
}

describe('each section’s feature in the window', () => {
  // A hint is a line of the window's page card rather than a sentence, so it runs to no full stop.
  test.each(SOUNDED)('says what to do in %s, pointing and pressing alike', slug => {
    const { point, touch } = LIVE[slug].hint
    expect([point, touch]).toStrictEqual([expect.stringMatching(/^[A-Z].*[a-z]$/u), expect.stringMatching(/^[A-Z].*[a-z]$/u)])
  })

  test.each([
    { name: 'EstablishZ',      slug: 'background' },
    { name: 'InstallTerminal', slug: 'reproduce'  }
  ] as const)('tells the $slug feature whether its section is shown', async ({ name, slug }) => {
    const { live } = await used(slug, false)
    expect(live.findComponent({ name }).props('shown')).toBe(false)
  })

})

describe('where a reader’s use of each feature leads', () => {
  test.each([
    { at: 'crew', heading: 'Distance and Survey',   href: '#distance-and-survey'   },
    { at: 'pass', heading: 'The Height From Orbit', href: '#the-height-from-orbit' }
  ])('leads from the $at way to $heading', async ({ at, heading, href }) => {
    const { held, live } = await used('background')
    live.findComponent({ name: 'EstablishZ' }).vm.$emit('used', at)
    expect(held).toStrictEqual([{ holding: `at ${heading}`, href: `${OPENER.link}${href}` }])
  })

  test('leads from a held gauge to the page holding it', async () => {
    const { held, live } = await used('data')
    live.findComponent({ name: 'CompactCatalog' }).vm.$emit('held', { gauge: 'NWLON_8418150', place: 'Portland' })
    expect(held).toStrictEqual([{
      holding : 'with Portland held',
      href    : `${OPENER.link}?gauge=NWLON_8418150#the-station-table`
    }])
  })

  test('leads from a pressed step to the page typing it, its graph opening no card', async () => {
    const { held, live } = await used('methods')
    const graph          = live.findComponent({ name: 'AnalysisGraph' })
    graph.vm.$emit('pressed', 'targets')
    expect(graph.props('cards')).toBe(false)
    expect(held).toStrictEqual([{
      holding : 'with targets held',
      href    : `${OPENER.link}?step=targets#declaring-a-step`
    }])
  })

  test('leads from the terminal, once used, to the page’s setup script', async () => {
    const { held, live } = await used('reproduce')
    live.findComponent({ name: 'InstallTerminal' }).vm.$emit('used')
    expect(held).toStrictEqual([{
      holding : 'at The Setup Script',
      href    : `${OPENER.link}#the-setup-script`
    }])
  })

  test.each(SOUNDED)('captions the %s feature in one plain line', async slug => {
    const { live } = await used(slug)
    expect(live.findAll(':scope > p, [data-at] ~ :last-child > .tm-stack-now').length).toBeLessThanOrEqual(1)
  })
})

describe('the sections each feature leads to', () => {
  test.each([
    { heading: 'Distance and Survey',   page: 'background/network.md' },
    { heading: 'The Height From Orbit', page: 'background/network.md' },
    { heading: 'The Station Table',     page: 'data/stations.md'      },
    { heading: 'Declaring a Step',      page: 'methods/graph.md'      },
    { heading: 'The Setup Script',      page: 'reproduce/clone.md'    }
  ])('opens $page at $heading, a section it still has', ({ heading, page }) => {
    expect(markdownOf(page)).toMatch(new RegExp(`^#{2,3} ${heading}$`, 'mu'))
  })
})
