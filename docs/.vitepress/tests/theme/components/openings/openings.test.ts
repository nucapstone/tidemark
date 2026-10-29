// @vitest-environment happy-dom
import { type VueWrapper, mount }   from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick }                 from 'vue'

const site = vi.hoisted((): Site => ({ frontmatter: {}, sidebar: {} }))
/**
 * The tables the Data pages set out, read where the mocked page and a plate
 * need one.
 */
const { TABLES } = await import('../../../../lib/shared/data/holdings.ts')

/**
 * VitePress resolves this against the site's own base only inside a build, and
 * hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({
    frontmatter : { value: site.frontmatter },
    page        : { value: { relativePath: TABLES.at(-1)!.page } },
    theme       : { value: { sidebar: site.sidebar } }
  }),
  withBase : (path: string) => `/under${path}`
}))

import { SOURCES }                    from '../../../../lib/config/sources.ts'
import { KIT_KEY, OPENINGS }          from '../../../../lib/shared/site/content-schemas.ts'
import * as paint                     from '../../../../lib/shared/drawing/paint.ts'
import { opening }                    from '../../../../theme/components/openings/openings.ts'
import { THEMED }                     from '../../../common/drawing/drawn.ts'
import { type Site, built, overview } from '../../../common/front/front.ts'
import { reloading, test }            from '../../../common/harness/mounting.ts'

reloading()

Object.assign(site, await built())
// The figure of a fresh clone reads the overview's own frontmatter, which the front page's lacks.
Object.assign(site.frontmatter, overview)
// The kit's catalog reads the modules reading each piece, which the configuration sets on its page alone.
Object.assign(site.frontmatter, { [KIT_KEY]: {} })

const drawn = (named: string): VueWrapper => mount({ render: () => opening(named, { of: TABLES[0]!.anchor }) })

describe('a page that opens on a drawing', () => {
  // The graph loads its own chunk, so the page it opens is drawn once that import settles.
  test.each(OPENINGS)('draws %s', async named => {
    const opened = drawn(named)
    await vi.dynamicImportSettled()
    await nextTick()
    expect(opened.element.childElementCount).toBeGreaterThan(0)
  })

  it.each([undefined, '', 'a drawing nothing defines', 7])('draws nothing for %s', named => {
    expect(opening(named)).toBeNull()
  })
})

describe('the two ways', () => {
  const ways = drawn('two-ways')

  it('leads on the line the splash turns on, stated rather than asked', () => {
    expect(ways.text()).toContain('Two ways to establish an elevation.')
    expect(ways.text()).not.toContain('?')
  })

  it('sets the two answers apart, one for today and one for what the project asks', () => {
    expect(ways.find('.tm-way.tm-way-now').exists()).toBe(true)
    expect(ways.find('.tm-way.tm-way-asks').exists()).toBe(true)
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

  it('numbers them as the drawing numbers its own pips', () => {
    expect(rail.findAll('.tm-source-number').map(number => number.text()))
      .toStrictEqual(['01', '02', '03', '04'])
  })
})

describe('the identity', () => {
  const sum = drawn('identity')

  it('reads as one sum for anyone who cannot see it', () => {
    expect(sum.get('[role="img"]').attributes('aria-label')).toBe('z equals h plus d')
  })

  it.each(Object.entries(paint.LENGTHS))('draws the sum’s %s in the %s the drawings paint it in',
    (letter, slot) => {
      const tone = paint.tone(letter as paint.Length)
      expect(sum.findAll(`.tm-sum .${tone}`).map(one => one.text())).toStrictEqual([letter])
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
