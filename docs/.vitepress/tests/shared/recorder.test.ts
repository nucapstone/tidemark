import { wcagContrast }         from 'culori'
import { describe, expect, it } from 'vitest'

import { recorderSheet } from '../../lib/config/stylesheets.ts'
import { PALETTE }       from '../../lib/shared/palette.ts'
import {
  coastSection,
  errorFrame,
  measurementChain
} from '../../lib/shared/drawings.ts'
import { heroStrip } from '../../lib/shared/strip.ts'
import {
  FOCUSES,
  PAINTS,
  SLOTS,
  standalone,
  themedCss
} from '../../lib/shared/paint.ts'
import { BEAM, swath } from '../../lib/shared/marks.ts'
import { PLATE, SECTION, STRIP, gapAt, passesAt, swell, tide } from '../../lib/shared/recorder.ts'
import { stripMotion } from '../../lib/shared/strip.ts'
import { range }       from '../../lib/shared/svg.ts'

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

const box = (drawing: string): number[] =>
  (/viewBox="([\d.\- ]+)"/u.exec(drawing)?.[1] ?? '').split(' ').map(Number)

/** Whether a point falls outside the box, allowing a unit for a stroke's own width. */
const outside = ([x, y]: [number, number], [left, top, across, down]: number[]): boolean =>
  x < left! - 1 || x > left! + across! + 1 || y < top! - 1 || y > top! + down! + 1

describe('every drawing', () => {
  it.each(Object.entries(DRAWINGS))('%s builds a well formed plate with no hole in it', (_, draw) => {
    const drawing = draw()
    expect(drawing.startsWith('<svg ')).toBe(true)
    expect(drawing).not.toMatch(/NaN|undefined|null/u)
    expect(box(drawing)).toHaveLength(4)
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
      const [left, top, across, down] = box(drawing) as [number, number, number, number]
      const points                    = [...drawing.matchAll(/\s(?:cx|x1|x2)="(-?[\d.]+)"\s[^>]*?(?:cy|y1|y2)="(-?[\d.]+)"/gu)]
      const strays                    = points.filter(([, x, y]) => outside([Number(x), Number(y)], [left, top, across, down]))
      expect(strays.map(([whole]) => whole)).toStrictEqual([])
    }
  )

  it.each(FOCUSES)('the %s frame windows a part of the plate it is cut from', focus => {
    const [left, top, across, down] = box(errorFrame(focus)) as [number, number, number, number]
    expect(outside([left, top], [0, 0, PLATE.width, SECTION.height])).toBe(false)
    expect(outside([left + across, top + down], [0, 0, PLATE.width, SECTION.height])).toBe(false)
  })
})

describe('the strip', () => {
  it('spaces its passes evenly and lands each one on a tick', () => {
    const at = passesAt()
    expect(at).toHaveLength(8)
    expect(at.every(x => x % 10 === 0)).toBe(true)
    expect(at.toSorted((a, b) => a - b)).toStrictEqual(at)
  })

  it('keeps every gap on one side of the trace, since the gap is the unknown', () => {
    const gaps = passesAt().map((_, index) => gapAt(index))
    expect(Math.min(...gaps)).toBeGreaterThan(0)
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(Math.min(...gaps))
  })

  it('draws a ring and a pass for each crossing', () => {
    const drawing = heroStrip()
    expect([...drawing.matchAll(/class="tr-ring"/gu)]).toHaveLength(passesAt().length)
  })

  it('rises and falls rather than running flat', () => {
    const heights = [0, 30, 60, 90].map(x => tide(x))
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(5)
  })
})

/**
 * Where a reading sits at one instant of the loop, as the browser draws it, which
 * is a straight line between the two keyframes on either side of that instant.
 */
const readingAt = (at: number, stops: readonly number[]): number => {
  const index  = Math.min(Math.floor(at * (stops.length - 1)), stops.length - 2)
  const across = 1 / (stops.length - 1)
  return stops[index]! + (stops[index + 1]! - stops[index]!) * (at - index * across) / across
}

describe('the strip in motion', () => {
  // A reading rides its own pass while the water rolls under it, and the two are the same
  // point. Keyframes sampled too coarsely walk a reading along a zigzag over a curve, which
  // reads at once as the marks coming apart, so the sampling is held to the wave rather
  // than to the clock.
  it('holds every reading on the water it is reading, at every instant of the loop', () => {
    const first = passesAt()[0]!
    const stops = [...stripMotion().matchAll(/translateY\((-?[\d.]+)px\)/gu)].map(([, y]) => Number(y))
    const strays = range(0, 1, 0.001).map(at =>
      Math.abs(readingAt(at, stops) - (tide(first + at * STRIP.span) - tide(first))))
    expect(Math.max(...strays)).toBeLessThan(0.5)
  })

  it('rolls the tape by exactly one tile, so the wave meets itself with no seam', () => {
    expect(stripMotion()).toContain(`translateX(-${STRIP.span}px)`)
  })

  it('holds still for a reader whose system asks for reduced motion', () => {
    expect(stripMotion()).toContain('@media (prefers-reduced-motion: no-preference)')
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
    const numbers = [...errorFrame(focus).matchAll(/<text[^>]*>(\d)<\/text>/gu)].map(([, digit]) => digit)
    expect(numbers).toStrictEqual([String(FOCUSES.indexOf(focus) + 1)])
  })

  it.each(FOCUSES)('%s is the one source a frame leaves at full strength', focus => {
    expect(errorFrame(focus)).toContain(`tr-focus-${focus}`)
  })

  it('carries every number on the wide scene, in the order the page lists them', () => {
    const numbers = [...coastSection().matchAll(/<text[^>]*>(\d)<\/text>/gu)].map(([, digit]) => digit)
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

  it('serves the site one rule set reading custom properties it defines for both schemes', () => {
    const sheet = themedCss()
    expect(sheet).toContain('.dark .tr {')
    for (const slot of SLOTS) expect(sheet).toContain(`var(--tr-${slot})`)
  })

  // The sheet the site serves carries the marks and the motion, and a drawing may name either.
  it('names no class the sheet leaves unpainted', () => {
    const sheet = new Set([...recorderSheet().matchAll(/^\.tr-([\w-]+)/gmu)].map(([, name]) => name))
    const drawn = new Set(Object.values(DRAWINGS)
      .flatMap(draw => [...draw().matchAll(/class="([^"]+)"/gu)]
        .flatMap(([, names]) => String(names).split(' ')))
      .filter(name => name.startsWith('tr-'))
      .map(name => name.slice(3)))
    expect([...drawn].filter(name => !sheet.has(name)).toSorted()).toStrictEqual([])
  })
})

describe('standalone', () => {
  const file = standalone(measurementChain())

  it('states its size, so a page reserves the room before the file loads', () => {
    expect(file).toMatch(/<svg width="600" height="660"/u)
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
    const framed        = standalone(errorFrame(focus))
    const [, left, top] = /viewBox="([\d.]+) ([\d.]+)/u.exec(framed) as string[]
    const paper         = /class="tr-paper"[^>]*x="([-\d.]+)" y="([-\d.]+)"/u.exec(framed) as string[]
    expect(Number(paper[1])).toBeCloseTo(Number(left) + 0.5)
    expect(Number(paper[2])).toBeCloseTo(Number(top) + 0.5)
  })
})
