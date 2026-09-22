import { wcagContrast }         from 'culori'
import { describe, expect, it } from 'vitest'

import { PALETTE } from '../../lib/shared/palette.ts'
import {
  coastSection,
  errorFrame,
  measurementChain
} from '../../lib/shared/drawings.ts'
import { heroStrip } from '../../lib/shared/hero.ts'
import {
  FOCUSES,
  PAINTS,
  SLOTS,
  standalone,
  themedCss
} from '../../lib/shared/paint.ts'
import { swell }                 from '../../lib/shared/recorder.ts'
import { CHAIN, PLATE, SECTION } from '../../lib/shared/schemas.ts'
import { type Box, viewBox }     from '../../lib/shared/svg.ts'
import { declaredFor, readsIn }  from '../common/sheet.ts'

// A shape inside a group the drawing translates carries coordinates local to that group,
// which is why the plain `x` and `y` a rect takes are left out rather than read against
// the plate. Every attribute below is written in the plate's own coordinates.
const ACROSS = ['cx', 'x1', 'x2']
const DOWN   = ['cy', 'y1', 'y2']

const DRAWINGS = {
  chain   : measurementChain,
  hero    : heroStrip,
  section : coastSection,
  ...Object.fromEntries(FOCUSES.map(focus => [`frame-${focus}`, () => errorFrame(focus)]))
}

const GROUNDS = [
  { ground: PALETTE['ground-lift'], scheme: 'light' },
  { ground: PALETTE['dark-lift'],   scheme: 'dark'  }
] as const

const NON_TEXT = 3


const beyond = (value: number, low: number, span: number): boolean =>
  value < low - 1 || value > low + span + 1

const outside = ([x, y]: [number, number], [left, top, across, down]: Box): boolean =>
  beyond(x, left, across) || beyond(y, top, down)

/**
 * Every coordinate of one kind a drawing sets that its box does not reach,
 * read one attribute at a time so a shape setting four of them has all four
 * held rather than the first pair alone.
 */
const strays = (drawing: string, kinds: string[], low: number, span: number): string[] =>
  [...drawing.matchAll(new RegExp(`\\s(?:${kinds.join('|')})="(-?[\\d.]+)"`, 'gu'))]
    .filter(([, value]) => beyond(Number(value), low, span))
    .map(([whole]) => whole.trim())

describe('every drawing', () => {
  it.each(Object.entries(DRAWINGS))('%s builds a well formed plate with no hole in it', (_, draw) => {
    const drawing = draw()
    expect(drawing.startsWith('<svg ')).toBe(true)
    expect(drawing).not.toMatch(/NaN|undefined|null/u)
    expect(() => viewBox(drawing)).not.toThrow()
  })

  // A reference to a gradient resolves inside its own drawing, never against another on the page.
  it.each(Object.entries(DRAWINGS))('%s resolves every reference it makes', (_, draw) => {
    const drawing = draw()
    const named   = new Set([...drawing.matchAll(/\sid="([^"]+)"/gu)].map(([, id]) => id))
    const used    = [...drawing.matchAll(/url\(#([^)]+)\)/gu)].map(([, id]) => id)
    expect(used.filter(id => !named.has(id))).toStrictEqual([])
  })

  // A whole plate holds every point it draws, whereas a framed detail is a window onto one.
  it.each(Object.entries(DRAWINGS).filter(([name]) => !name.startsWith('frame')))(
    '%s keeps every point inside the box it declares',
    (_, draw) => {
      const drawing                   = draw()
      const [left, top, across, down] = viewBox(drawing)
      expect(strays(drawing, ACROSS, left, across)).toStrictEqual([])
      expect(strays(drawing, DOWN, top, down)).toStrictEqual([])
    }
  )

  it.each(FOCUSES)('the %s frame windows a part of the plate it is cut from', focus => {
    const [left, top, across, down] = viewBox(errorFrame(focus))
    expect(outside([left, top], [0, 0, PLATE.width, SECTION.height])).toBe(false)
    expect(outside([left + across, top + down], [0, 0, PLATE.width, SECTION.height])).toBe(false)
  })
})

describe('the coast', () => {
  it('holds the sea within a hand’s breadth of the datum it is measured from', () => {
    const heights = [40, 300, 700].map(x => swell(x))
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(20)
  })

  it.each(FOCUSES)('%s gets a frame carrying its own number and no other', focus => {
    const numbers = [...errorFrame(focus).matchAll(/<text[^>]*>(\d+)<\/text>/gu)].map(([, digit]) => digit)
    expect(numbers).toStrictEqual([String(FOCUSES.indexOf(focus) + 1)])
  })

  it.each(FOCUSES)('%s is the one source a frame leaves at full strength', focus => {
    expect(errorFrame(focus)).toContain(`tr-focus-${focus}`)
  })

  it('carries every number on the wide scene, in the order the page lists them', () => {
    const numbers = [...coastSection().matchAll(/<text[^>]*>(\d+)<\/text>/gu)].map(([, digit]) => digit)
    expect(numbers).toStrictEqual(['1', '2', '3', '4'])
  })
})

describe('the rules', () => {
  it('paints every slot from a color the palette declares', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const slot of SLOTS) expect(PALETTE[PAINTS[scheme][slot]]).toMatch(/^#[0-9a-f]{6}$/u)
    }
  })

  it.each(GROUNDS)('holds the marks a reader must see at the non-text ratio on $scheme', ({ ground, scheme }) => {
    for (const slot of ['accent', 'deep', 'trace'] as const) {
      expect(wcagContrast(PALETTE[PAINTS[scheme][slot]], ground)).toBeGreaterThanOrEqual(NON_TEXT)
    }
  })

  // Which class carries which mark is held by `tests/shared/marks.test.ts`, across every
  // drawing the site draws rather than the committed figures alone.
  it('serves the site one rule set reading custom properties it defines for both schemes', () => {
    const sheet  = themedCss()
    const tokens = declaredFor(sheet, 'dark', 'tr')
    const reads  = readsIn(sheet)
    for (const slot of SLOTS) {
      expect(tokens[`--tr-${slot}`]).toBeDefined()
      expect(reads).toContain(`--tr-${slot}`)
    }
  })

  // The site already declares every palette color as a property, so a slot names one
  // rather than restating its hex, and a palette change reaches the drawings with it.
  it('points every slot at the palette property the site declares rather than at a hex', () => {
    const sheet = themedCss()
    const dark  = declaredFor(sheet, 'dark', 'tr')
    expect(sheet).not.toMatch(/#[\da-f]{6}/u)
    for (const slot of SLOTS) {
      expect(dark[`--tr-${slot}`]?.reads).toStrictEqual([`--tm-${PAINTS.dark[slot]}`])
      expect(readsIn(sheet)).toContain(`--tm-${PAINTS.light[slot]}`)
    }
  })
})

describe('standalone', () => {
  const file = standalone(measurementChain())

  it('states its size, so a page reserves the room before the file loads', () => {
    expect(file).toContain(`width="${CHAIN.width}"`)
    expect(file).toContain(`height="${CHAIN.height}"`)
  })

  it('paints its own paper and its own dark scheme, which an embedded image cannot inherit', () => {
    expect(file).toContain('class="tr-paper"')
    expect(file).toContain('@media (prefers-color-scheme: dark)')
  })

  // The dark scheme redefines the slots alone, so each mark's rule is written once.
  it('writes each rule once and the slots once per scheme', () => {
    expect(file.match(/\.tr-paper \{/gu)).toHaveLength(1)
    expect(file.match(/--tr-ground:/gu)).toHaveLength(2)
  })

  it('trims the drawing to the paper, so no fill runs past a rounded corner', () => {
    expect(file).toContain('<clipPath id="tr-paper">')
    expect(file).toContain('<g clip-path="url(#tr-paper)">')
  })

  it('ends on a newline, so the committed file reads as text', () => {
    expect(file.endsWith('\n')).toBe(true)
  })

  // Every drawing reaches this through `plate`, which always writes one, so a drawing
  // without a viewBox is a mistake in the code rather than a size to guess at.
  it('refuses a drawing with no viewBox rather than laying its paper at a guessed size', () => {
    expect(() => standalone('<svg xmlns="http://www.w3.org/2000/svg">\n<g/>\n</svg>'))
      .toThrow(/no viewBox/u)
  })

  // A frame carries the origin of the window it was cut through rather than the plate's.
  it.each(FOCUSES)('lays the %s frame’s paper at the corner that frame starts from', focus => {
    const framed      = standalone(errorFrame(focus))
    const [left, top] = viewBox(framed)
    const paper       = /class="tr-paper"[^>]*x="([-\d.]+)" y="([-\d.]+)"/u.exec(framed) as string[]
    expect(Number(paper[1])).toBeCloseTo(left + 0.5)
    expect(Number(paper[2])).toBeCloseTo(top + 0.5)
  })
})
