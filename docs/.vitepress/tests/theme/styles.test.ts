import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { measurementChain }                            from '../../lib/shared/drawings.ts'
import { PLATE_MARK, embedded, standalone, themedCss } from '../../lib/shared/paint.ts'
import { docsDir }                                     from '../../lib/shared/paths.ts'
import { CHART }                                       from '../../lib/shared/schemas.ts'
import { OPEN }                                        from '../../theme/components/coast-map.ts'
import { attributesIn, classesIn, declaredFor }        from '../common/sheet.ts'

const styles = path.join(docsDir(import.meta.url), '.vitepress', 'theme', 'styles')
const base   = fs.readdirSync(styles).map(name => fs.readFileSync(path.join(styles, name), 'utf8')).join('')

const painted = themedCss()

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(classesIn(base)).toContain(PLATE_MARK)
    expect(declaredFor(base, PLATE_MARK).width?.percent).toBe(100)
  })

  // The defect this guards against returning: a rule keyed on an image's own source matched
  // under `mise dev` and matched nothing in the deployed site, because the build rewrites
  // every asset to a hashed address under `/assets/`. A drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const keyed = attributesIn(base)
    expect(keyed.map(one => one.name)).not.toContain('src')
    expect(keyed.map(one => one.name)).not.toContain('href')
    expect(keyed.map(one => one.value).join(' ')).not.toMatch(/figures\/|\/assets\//u)
  })

  // The committed file is a document of its own that a browser reads without the site's
  // sheet, so it carries its own rules, whereas the same drawing set inside a page must not.
  it('gives the committed file its own rules and the embedded drawing none', () => {
    const drawing = measurementChain()
    expect(standalone(drawing)).toContain('<style')
    expect(embedded(drawing, 'a stretch of water')).not.toContain('<style')
  })

  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(declaredFor(painted, 'tr-paper').fill?.reads).toContain('--tr-ground')
    expect(declaredFor(painted, 'dark', 'tr')['--tr-ground']).toBeDefined()
  })

  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    const { bottom } = declaredFor(base, 'tm-chart-key')
    expect(bottom?.percent).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(attributesIn(base).filter(one => one.name === OPEN)).not.toStrictEqual([])
  })

  it('sets a card\'s coordinates on the card surface rather than on the name band', () => {
    expect(declaredFor(base, 'tm-station-coords').background?.reads).toContain('--vp-c-bg-elv')
  })
})
