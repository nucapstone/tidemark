import { wcagContrast }         from 'culori'
import { describe, expect, it } from 'vitest'

import { PALETTE }       from '../../lib/shared/palette.ts'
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
import { BEAM, swath }                   from '../../lib/shared/marks.ts'
import { CHAIN, PLATE, SECTION, swell }  from '../../lib/shared/recorder.ts'
import { type Box, viewBox }             from '../../lib/shared/svg.ts'
import { declaredFor, readsIn }          from '../common/sheet.ts'

const DRAWINGS = {
  chain   : measurementChain,
  hero    : heroStrip,
  section : coastSection,
  ...Object.fromEntries(FOCUSES.map(focus => [`frame-${focus}`, () => errorFrame(focus)]))
}

/** The grounds a drawing is set on, light then dark, which every mark has to hold against. */
const GROUNDS = [
  { ground: PALETTE['ground-lift'], scheme: 'light' },
  { ground: PALETTE['dark-lift'],   scheme: 'dark'  }
] as const

const NON_TEXT = 3

/** A flat sea, since a beam's shape follows from where the water is rather than from its wave. */
const water = (): number => 300

/** Whether one coordinate falls outside its side of the box, allowing a unit for a stroke's own width. */
const beyond = (value: number, low: number, span: number): boolean =>
  value < low - 1 || value > low + span + 1

const outside = ([x, y]: [number, number], [left, top, across, down]: Box): boolean =>
  beyond(x, left, across) || beyond(y, top, down)

// A shape inside a group the drawing translates carries coordinates local to that group,
// which is why the plain `x` and `y` a rect takes are left out rather than read against
// the plate. Every attribute below is written in the plate's own coordinates.
const ACROSS = ['cx', 'x1', 'x2']
const DOWN   = ['cy', 'y1', 'y2']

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

describe('the beam', () => {

  it('opens a pair of swaths with the gap at nadir between them', () => {
    const wedges = swath([500, 60], water, { nadir: 40, reach: 120 })
    expect(wedges.filter(mark => mark.includes('tr-swath'))).toHaveLength(2)
    expect(wedges.filter(mark => mark.includes('tr-footprint'))).toHaveLength(2)
  })

  // Nothing cuts a swath short out at sea, whereas a shore cuts the near one.
  it('reaches its full span where nothing stands in the way, and stops at a shore where one does', () => {
    const full = swath([500, 60], water, { nadir: 40, reach: 120 })
    const cut  = swath([500, 60], water, { nadir: 40, reach: 120 }, 600)
    expect(full.at(-1)).toContain('660')
    expect(cut.at(-1)).toContain('600')
  })

  it('leaves the craft from the same drop below it wherever it is drawn', () => {
    const [high, low] = [swath([500, 60], water, BEAM), swath([500, 160], water, BEAM)]
    expect(high[1]).toContain('76')
    expect(low[1]).toContain('176')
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
