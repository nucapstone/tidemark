// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount }          from '@vue/test-utils'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const site = vi.hoisted((): Site & { provenance?: typeof provenance } => ({ frontmatter: {}, sidebar: {} }))
/**
 * The tables the Data pages set out, read where the mocked page and a plate
 * need one.
 */
const { TABLES } = await import('../../../../../docs/.vitepress/lib/shared/data/holdings.ts')

/**
 * VitePress resolves this against the site's own base only inside a build, and
 * hands a component the page's data, the scheme, and the releases a replay
 * rebuilds only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  dataSymbol : Symbol('data'),
  useData  : () => ({
    frontmatter : { value: site.frontmatter },
    isDark      : { value: false },
    page        : { value: { relativePath: TABLES.at(-1)!.page } },
    params      : { value: {} },
    theme       : {
      value: {
        provenance : site.provenance,
        replayable : [{ bytes: 5.3e9, published: '2026-11-14T21:38:44Z', tag: '1.3.0' }],
        sidebar    : site.sidebar
      }
    }
  }),
  withBase : (path: string) => `/under${path}`
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
})

import { SOURCES }                         from '../../../../../docs/.vitepress/lib/config/sources.ts'
import { KIT_KEY, OPENINGS }               from '../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import * as paint                          from '../../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { opening }                         from '../../../../../docs/.vitepress/theme/components/openings/openings.tsx'
import { THEMED }                          from '../../../common/drawing/drawn.ts'
import { type Site, built, overview }      from '../../../common/front/front.ts'
import { facing, test }                    from '../../../common/harness/mounting.ts'
import { built as provenance, staticData } from '../../../common/sandbox/built.ts'

Object.assign(site, await built(), { provenance })
// The figure of a fresh clone reads the overview's own frontmatter, which the front page's lacks.
Object.assign(site.frontmatter, overview)
// The kit's catalog reads the modules reading each piece, which the configuration sets on its page alone.
Object.assign(site.frontmatter, { [KIT_KEY]: {} })

const drawn = (named: string): VueWrapper => mount({ render: () => opening(named, { of: TABLES[0]!.anchor }) })

/**
 * Draws the opening `named` once the chunk holding it and every chunk it loads
 * have settled, since each drawing but the source rail loads apart from the
 * theme.
 */
const settled = async (named: string): Promise<VueWrapper> => {
  const opened = drawn(named)
  await vi.dynamicImportSettled()
  await flushPromises()
  return opened
}

// The sandbox's cabinet reads the replay's results and each visual's page, which no server here serves.
beforeEach(() => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })))
  void facing()
})

describe('what the openings load on every page', () => {
  it('reaches no page-only drawing or its data through a static import, only the palette’s roles every page shares', () => {
    expect(staticData('theme/components/openings/openings.tsx')).toStrictEqual(['roles.json'])
  })
})

describe('a page that opens on a drawing', () => {
  test.each(OPENINGS)('draws %s', async named => {
    expect((await settled(named)).element.childElementCount).toBeGreaterThan(0)
  })

  test('opens the coverage lanes on their own filter', async () => {
    const lanes = mount({ render: () => opening('filter', { of: 'lanes' }) })
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(lanes.findComponent({ name: 'LanesFilter' }).exists()).toBe(true)
  })

  it.each([undefined, '', 'a drawing nothing defines', 7])('draws nothing for %s', named => {
    expect(opening(named)).toBeNull()
  })
})

describe('the two ways', async () => {
  const ways = await settled('two-ways')

  it('leads on the line the splash turns on, stated rather than asked', () => {
    expect(ways.text()).toContain('Two ways to establish an elevation.')
    expect(ways.text()).not.toContain('?')
  })

  it('sets the two answers apart, one for today and one for what the project asks', () => {
    const sides = ways.findAll('p + div > div')
    expect(sides.map(side => side.get('span').text())).toStrictEqual(['Today', 'This project asks'])
    expect(new Set(sides.map(side => side.classes().find(name => /^border-t-[a-z]/u.test(name))))).toHaveProperty('size', 2)
  })

  it('names who does the measuring on each side', () => {
    expect(ways.text()).toContain('A crew, when one can come')
    expect(ways.text()).toContain('A satellite, every 21 days')
  })
})

describe('the source rail', () => {
  const rail = drawn('sources')

  it('leads to every page that takes one source in full', () => {
    expect(rail.findAll('a').map(link => link.attributes('href')))
      .toStrictEqual(SOURCES.map(source => `/under${source.page}`))
  })

  it('numbers them as the table numbers its rows', () => {
    expect(rail.findAll('a > span:first-child').map(number => number.text()))
      .toStrictEqual(['01', '02', '03', '04'])
  })
})

describe('the identity', async () => {
  const sum = await settled('identity')

  it('reads as one sum for anyone who cannot see it', () => {
    expect(sum.get('[role="img"]').attributes('aria-label')).toBe('z equals h plus d')
  })

  it.each(Object.entries(paint.LENGTHS))('draws the sum’s %s in the %s the drawings paint it in',
    (letter, slot) => {
      const tone = paint.tone(letter as paint.Length)
      expect(sum.findAll(`[role="img"] .${tone}`).map(one => one.text())).toStrictEqual([letter])
      expect(THEMED.declaredFor(tone).color?.reads).toStrictEqual([paint.slotted(slot)])
    })

  it('stands inside the drawings’ own slots, so every tone reads the one each drawing paints', () => {
    expect(sum.classes()).toContain('tr')
  })

  it('names what each term is, beneath the sum they make', () => {
    expect(sum.text()).toContain('The elevation of the sensor')
    expect(sum.text()).toContain('The height of the water')
    expect(sum.text()).toContain('The distance down to the water')
  })

  it('says which of the three a survey is needed for', () => {
    expect(sum.text()).toContain('Only one of the three has to be surveyed.')
  })
})
