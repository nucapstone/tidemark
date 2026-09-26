import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import * as swatch          from '../../lib/markdown/swatch.ts'
import { measurementChain } from '../../lib/shared/drawings.ts'
import * as paint           from '../../lib/shared/paint.ts'
import { CHART }            from '../../lib/shared/schemas.ts'
import { OPEN }             from '../../theme/components/coast-map.ts'
import { stylesIn }         from '../common/markup.ts'
import * as sheet           from '../common/sheet.ts'

const STYLES = new URL('../../theme/styles/', import.meta.url)
const SHEETS = fs.globSync('*.css', { cwd: STYLES })
  .map(name => fs.readFileSync(new URL(name, STYLES), 'utf8'))
  .join('\n')
const painted = paint.themedCss()

/**
 * Whether a class belongs to the drawings' own namespace.
 */
const drawn = (name: string): boolean => name === 'tr' || name.startsWith('tr-')

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(sheet.classesIn(SHEETS)).toContain(paint.PLATE_MARK)
    expect(sheet.declaredFor(SHEETS, paint.PLATE_MARK).width?.percent).toBe(100)
  })

  // The build rewrites every asset to a hashed `/assets/` address, so a drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const keyed = sheet.attributesIn(SHEETS)
    expect(keyed.map(one => one.name)).not.toContain('src')
    expect(keyed.map(one => one.name)).not.toContain('href')
    expect(keyed.map(one => one.value).join(' ')).not.toMatch(/figures\/|\/assets\//u)
  })

  it('gives the committed file its own rules and the embedded drawing none', () => {
    const drawing = measurementChain()
    expect(stylesIn(paint.standalone(drawing))).toHaveLength(1)
    expect(stylesIn(paint.embedded(drawing, 'a stretch of water'))).toStrictEqual([])
  })

  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(sheet.declaredFor(painted, 'tr-paper').fill?.reads).toContain('--tr-ground')
    expect(sheet.declaredFor(painted, 'dark', 'tr')['--tr-ground']).toBeDefined()
  })

  it('paints no drawing on the page by the reader’s scheme, only by the dark class the site sets', () => {
    expect([...sheet.schemedIn(`${SHEETS}\n${painted}`)].filter(drawn)).toStrictEqual([])
  })

  it('leaves the committed file, which no page sheet reaches, to follow the reader’s scheme', () => {
    const [own] = stylesIn(paint.standalone(measurementChain()))
    expect([...sheet.schemedIn(own!)].filter(drawn)).not.toStrictEqual([])
  })

  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    const { bottom } = sheet.declaredFor(SHEETS, 'tm-chart-key')
    expect(bottom?.percent).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(sheet.attributesIn(SHEETS).filter(one => one.name === OPEN)).not.toStrictEqual([])
  })

  it('sets a card’s coordinates on the card surface rather than on the name band', () => {
    expect(sheet.declaredFor(SHEETS, 'tm-station-coords').background?.reads).toContain('--vp-c-bg-elv')
  })
})

describe('the swatch a hex the palette holds opens on', () => {
  it('paints the swatch from the color the swatch rule sets on its code span', () => {
    expect(sheet.declaredFor(SHEETS, swatch.SWATCH_MARK).background?.reads).toStrictEqual([swatch.SWATCH_COLOR])
  })
})

describe('the classes a sheet reads', () => {
  it('takes no class a selector asks an element to lack', () => {
    expect(sheet.declaredFor(':not(.dark) .tr { --tr-ground: red }', 'dark', 'tr')).toStrictEqual({})
  })

  it('reads a percentage as the round figure the sheet wrote', () => {
    expect(sheet.declaredFor('.tr-plate { width: 2% }', 'tr-plate').width?.percent).toBe(2)
  })
})
