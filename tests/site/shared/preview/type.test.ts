import { describe, expect, it } from 'vitest'

import { FACES }    from '../../../../docs/.vitepress/lib/shared/identity/faces.ts'
import { PREVIEW }  from '../../../../docs/.vitepress/lib/shared/preview/schemas.ts'
import { SECTIONS } from '../../../../docs/.vitepress/lib/shared/site/registries.ts'
import * as routes  from '../../../../docs/.vitepress/lib/shared/site/routes.ts'
import { SIDEBAR }  from '../../common/site/sidebar.ts'
import { KIT }      from '../../common/preview/preview.ts'

const { numerals, text, title } = KIT.faces
/**
 * The text face's outline of `content` from `at`, 40 pixels tall.
 */
const outline = (content: string, at: readonly [number, number] = [0, 0]): string => text.outline(content, at, 40)
/**
 * Every x a path's data moves or draws to.
 */
const xs      = (d: string): number[] => [...d.matchAll(/[MLQCZ]([^MLQCZ]*)/gu)]
  .flatMap(([, values]) => values!.trim().split(/\s+/u).filter(Boolean).map(Number).filter((_, k) => k % 2 === 0))
const FITTING                   = PREVIEW.halo.title
/**
 * Every title a section card sets, meaning each section's own name and the
 * title of every page its sidebar lists.
 */
const TITLES = [
  ...SECTIONS.map(({ label }) => label),
  ...SECTIONS.flatMap(({ slug }) => routes.pagesOf(SIDEBAR, slug)).map(page => page.title)
]

describe('a typeface', () => {
  it.each(Object.entries(FACES))('reads the %s face from the file the package ships it as', (kind, face) => {
    expect(KIT.faces[kind as keyof typeof FACES].loaded)
      .toMatchObject({ name: face.family, style: 'normal', weight: 400 })
  })

  it('measures every letter of the mono face at one advance', () => {
    expect(numerals.width('MMMM', 20)).toBeCloseTo(numerals.width('iiii', 20), 6)
  })

  it('measures a run in proportion to its size', () => {
    expect(text.width('Satellite altimetry', 62)).toBeCloseTo(text.width('Satellite altimetry', 31) * 2, 6)
  })

  it('adds the space between letters after every letter but the last', () => {
    expect(numerals.width('ABCD', 20, 3) - numerals.width('ABCD', 20)).toBeCloseTo(9, 6)
  })

  it('stands the baseline of a line one size tall between its top and its foot', () => {
    expect([numerals.baseline(20), numerals.baseline(23)]).toStrictEqual([17, 20])
  })

  it('stands its capitals at the height the face declares', () => {
    expect(numerals.capitals(100)).toBeCloseTo(73, 0)
  })
})

describe('drawing a run of words as outlines', () => {
  it('draws nothing for no words', () => {
    expect(outline('')).toBe('')
  })

  it.each([[0, 0], [120, 300]])('moves every point with where the run starts, from %d across', (x, y) => {
    expect(xs(outline('Tide', [x, y])).map(one => Math.round((one - x) * 10)))
      .toStrictEqual(xs(outline('Tide')).map(one => Math.round(one * 10)))
  })

  it('ends a run within a tenth of its size of where the face measures it to end', () => {
    expect(Math.abs(Math.max(...xs(outline('Tidemark'))) - text.width('Tidemark', 40))).toBeLessThan(4)
  })

  it('sets the title face’s lining figures where a feature turns them on, each figure a different glyph', () => {
    expect(title.outline('2026', [0, 0], 40, 0, ['lnum'])).not.toBe(title.outline('2026', [0, 0], 40))
  })

  it('spaces the letters apart by the spacing it is given', () => {
    expect(Math.max(...xs(numerals.outline('ab', [0, 0], 20, 10))) - Math.max(...xs(numerals.outline('ab', [0, 0], 20)))).toBeCloseTo(10, 1)
  })
})

describe('setting a title', () => {
  it.each(TITLES)('sets “%s” with no line running past its room', named => {
    const { lines, size } = title.setting(named, FITTING)
    expect(lines.join(' ')).toBe(named)
    expect(lines.length).toBeLessThanOrEqual(FITTING.most)
    expect(Math.max(...lines.map(line => title.width(line, size)))).toBeLessThanOrEqual(FITTING.width)
    expect(size).toBeGreaterThanOrEqual(FITTING.min)
  })

  it('takes one line wherever the whole title fits at the largest size', () => {
    expect(title.setting('Methods', FITTING)).toStrictEqual({ lines: ['Methods'], size: FITTING.max })
  })

  it('breaks a title over another line before setting it smaller', () => {
    const { lines, size } = title.setting('The Analysis Graph', FITTING)
    expect(lines).toStrictEqual(['The Analysis', 'Graph'])
    expect(size).toBeGreaterThan(FITTING.width / title.width('The Analysis Graph', 1))
  })

  it('leaves no short word alone on a line, setting the title smaller instead', () => {
    expect(title.setting('The Unsurveyed', FITTING).lines).toStrictEqual(['The Unsurveyed'])
  })

  it('takes the most even of the breaks that fit at a size', () => {
    expect(title.setting('Where a Gauge Sits', FITTING).lines).toStrictEqual(['Where a', 'Gauge Sits'])
  })

  it('takes the break setting a title narrowest where no size fits', () => {
    expect(title.setting('Inside the Station Catalog', { ...FITTING, width: 420 }).lines)
      .toStrictEqual(['Inside the', 'Station Catalog'])
  })

  it('scales a title no size fits down until its widest line fits, rather than letting it run past', () => {
    const named           = 'Studies Behind the Comparison of Every Gauge Along the Coast'
    const { lines, size } = title.setting(named, FITTING)
    expect(size).toBeLessThan(FITTING.min)
    expect(Math.max(...lines.map(line => title.width(line, size)))).toBeLessThanOrEqual(FITTING.width)
  })
})
