import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { OPEN }                  from '../../theme/components/coast-map.ts'
import { CHART }                 from '../../lib/shared/coast.ts'
import { embedded, PLATE_MARK, standalone, themedCss } from '../../lib/shared/paint.ts'
import { measurementChain }      from '../../lib/shared/drawings.ts'
import { docsDir }               from '../../lib/shared/paths.ts'
import {
  classesIn,
  declaredWhere,
  namesClass,
  selectorsIn
} from '../common/sheet.ts'

const base = fs.readFileSync(
  path.join(docsDir(import.meta.url), '.vitepress', 'theme', 'styles', 'base.css'),
  'utf8'
)

const painted = themedCss()

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(classesIn(base)).toContain(PLATE_MARK)
    expect(declaredWhere(base, rule => namesClass(rule.selector, PLATE_MARK)).width).toBe('100%')
  })

  // The defect this guards against returning: a rule keyed on an image's own source matched
  // under `mise dev` and matched nothing in the deployed site, because the build rewrites
  // every asset to a hashed address under `/assets/`. A drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const keyed = selectorsIn(base).filter(one => /\[src|figures\/|\/assets\//u.test(one))
    expect(keyed).toStrictEqual([])
  })

  // The committed file is a document of its own that a browser reads without the site's
  // sheet, so it carries its own rules, whereas the same drawing set inside a page must not.
  it('gives the committed file its own rules and the embedded drawing none', () => {
    const drawing = measurementChain()
    expect(standalone(drawing)).toContain('<style')
    expect(embedded(drawing, 'a stretch of water')).not.toContain('<style')
  })

  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(declaredWhere(painted, rule => namesClass(rule.selector, 'tr-paper')).fill)
      .toBe('var(--tr-ground)')
    expect(declaredWhere(painted, rule => rule.selector === '.dark .tr')['--tr-ground'])
      .toBeDefined()
  })

  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    const { bottom } = declaredWhere(base, rule => namesClass(rule.selector, 'tm-chart-key'))
    expect(bottom).toMatch(/%$/u)
    expect(Number(bottom!.replace('%', ''))).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(selectorsIn(base).filter(one => one.includes(`[${OPEN}]`))).not.toStrictEqual([])
  })

  it('sets a card\'s coordinates on the card surface rather than on the name band', () => {
    expect(declaredWhere(base, rule => namesClass(rule.selector, 'tm-station-coords')).background)
      .toBe('var(--vp-c-bg-elv)')
  })
})
