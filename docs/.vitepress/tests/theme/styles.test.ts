import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { OPEN }                  from '../../theme/components/coast-map.ts'
import { CHART }                 from '../../lib/shared/coast.ts'
import { embedded, PLATE_MARK, standalone, themedCss } from '../../lib/shared/paint.ts'
import { measurementChain }      from '../../lib/shared/drawings.ts'
import { docsDir }               from '../../lib/shared/paths.ts'

const base = fs.readFileSync(
  path.join(docsDir(import.meta.url), '.vitepress', 'theme', 'styles', 'base.css'),
  'utf8'
)

const painted = themedCss()

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(base).toMatch(new RegExp(`\\.${PLATE_MARK} \\{[^}]*width\\s*:\\s*100%`, 'u'))
  })

  // The defect this guards against returning: a rule keyed on an image's own source matched
  // under `mise dev` and matched nothing in the deployed site, because the build rewrites
  // every asset to a hashed address under `/assets/`. A drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const selectors = [...base.matchAll(/^([^@{}\n][^{}\n]*)\{/gmu)].map(([, found]) => found!.trim())
    expect(selectors.filter(one => /\[src|figures\/|\/assets\//u.test(one))).toStrictEqual([])
  })

  // The committed file is a document of its own that a browser reads without the site's
  // sheet, so it carries its own rules, whereas the same drawing set inside a page must not.
  it('gives the committed file its own rules and the embedded drawing none', () => {
    const drawing = measurementChain()
    expect(standalone(drawing)).toContain('<style')
    expect(embedded(drawing, 'a stretch of water')).not.toContain('<style')
  })

  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(painted).toContain('.tr-paper { fill: var(--tr-ground);')
    expect(painted).toMatch(/\.dark \.tr \{[^}]*--tr-ground:/u)
  })

  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    const found = /\.tm-chart-key \{[^}]*bottom\s*:\s*([\d.]+)%/u.exec(base)
    expect(found).not.toBeNull()
    expect(Number(found![1])).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(base).toContain(`.tm-pin[${OPEN}]`)
  })

  it('sets a card\'s coordinates on the card surface rather than on the name band', () => {
    expect(base).toMatch(/\.tm-station-coords \{[^}]*background\s*:\s*var\(--vp-c-bg-elv\)/u)
  })
})
