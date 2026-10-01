import { describe, expect, it } from 'vitest'

import { FIGURES }                           from '../../../lib/config/figures.ts'
import * as drawings                         from '../../../lib/shared/drawing/drawings.ts'
import { heroStrip }                         from '../../../lib/shared/front/strip/hero.ts'
import * as paint                            from '../../../lib/shared/drawing/paint.ts'
import * as recorder                         from '../../../lib/shared/drawing/recorder.ts'
import * as schemas                          from '../../../lib/shared/drawing/schemas.ts'
import { type Box, fmt }                     from '../../../lib/shared/svg.ts'
import { attributeOf, carrying, elementsIn } from '../../common/markup.ts'
import { spread }                            from '../../common/measure.ts'

// A rect's own `x` and `y` are left out, since inside a translated group they are local to it.
const ACROSS = ['cx', 'x1', 'x2']
const DOWN   = ['cy', 'y1', 'y2']
const FRAMES = new Set(paint.FOCUSES.map(focus => `error_${focus}`))
/**
 * Every plate the site draws, as the markup it roots and the box it was built
 * over, with each committed figure written as the file `mise draw` commits.
 */
const PLATES: Record<string, () => { box: Box, markup: string }> = {
  ...Object.fromEntries(Object.entries(FIGURES).map(([name, draw]) => [name, () => {
    const drawing = draw()
    return { box: drawing.box, markup: paint.standalone(drawing) }
  }])),
  hero: () => ({ box: [0, 0, schemas.PLATE.width, schemas.PLATE.height], markup: heroStrip() })
}

const beyond = (value: number, low: number, span: number): boolean =>
  value < low - 1 || value > low + span + 1

const numbers = ({ marks }: paint.Drawing): string[] =>
  [...marks.join('').matchAll(/<text[^>]*>(\d+)<\/text>/gu)].map(([, digit]) => digit!)

const outside = ([x, y]: [number, number], [left, top, across, down]: Box): boolean =>
  beyond(x, left, across) || beyond(y, top, down)

const rootOf = (markup: string) => elementsIn(markup)[0]!.node

/**
 * Every coordinate of one kind a drawing sets that its box does not reach, read
 * one attribute at a time so a shape setting four of them has all four held
 * rather than the first pair alone.
 */
const strays = (markup: string, kinds: readonly string[], low: number, span: number): string[] =>
  elementsIn(markup).flatMap(({ node }) => kinds
    .map(kind => [kind, attributeOf(node, kind)] as const)
    .filter(([, value]) => value !== undefined && beyond(Number(value), low, span))
    .map(([kind, value]) => `${kind}="${value}"`))

describe('every drawing', () => {
  it.each(Object.entries(PLATES))('%s builds a well formed plate over the box it was given', (_, plate) => {
    const { box, markup } = plate()
    expect(markup.startsWith('<svg ')).toBe(true)
    expect(markup).not.toMatch(/NaN|undefined|null/u)
    expect(attributeOf(rootOf(markup), 'viewBox')).toBe(box.map(fmt).join(' '))
  })

  // A reference to a gradient resolves inside its own drawing, never against another on the page.
  it.each(Object.entries(PLATES))('%s resolves every reference it makes', (_, plate) => {
    const held  = elementsIn(plate().markup)
    const named = new Set(held.map(({ node }) => attributeOf(node, 'id')))
    const used  = held.flatMap(({ node }) => node.props.map(({ name }) => attributeOf(node, name)))
      .flatMap(value => [...String(value).matchAll(/url\(#([^)]+)\)/gu)].map(([, id]) => id))
    expect(used.filter(id => !named.has(id))).toStrictEqual([])
  })

  // A whole plate holds every point it draws, whereas a framed detail is a window onto one.
  it.each(Object.entries(PLATES).filter(([name]) => !FRAMES.has(name)))(
    '%s keeps every point inside the box it declares',
    (_, plate) => {
      const { box: [left, top, across, down], markup } = plate()
      expect(strays(markup, ACROSS, left, across)).toStrictEqual([])
      expect(strays(markup, DOWN, top, down)).toStrictEqual([])
    }
  )

  it.each(paint.FOCUSES)('the %s frame windows a part of the plate it is cut from', focus => {
    const [left, top, across, down] = drawings.errorFrame(focus).box
    const plate: Box                = [0, 0, schemas.PLATE.width, schemas.SECTION.height]
    expect(outside([left, top], plate)).toBe(false)
    expect(outside([left + across, top + down], plate)).toBe(false)
  })
})

describe('the coast', () => {
  it('holds the sea within a hand’s breadth of the datum it is measured from', () => {
    expect(spread([40, 300, 700].map(x => recorder.swell(x)))).toBeLessThan(20)
  })

  it('stands a run its own height either side of its level, a whole length from crest to crest', () => {
    const run = { height: 4, lag: 0, length: 110 }
    expect(recorder.wave(run.length / 4, run)).toBeCloseTo(run.height)
    expect(recorder.wave(run.length * 3 / 4, run)).toBeCloseTo(-run.height)
    expect(recorder.wave(run.length * 5 / 4, run)).toBeCloseTo(run.height)
  })

  it.each(paint.FOCUSES)('%s gets a frame carrying its own number and no other', focus => {
    expect(numbers(drawings.errorFrame(focus))).toStrictEqual([String(paint.FOCUSES.indexOf(focus) + 1)])
  })

  it.each(paint.FOCUSES)('%s is the one source a frame leaves at full strength', focus => {
    expect(drawings.errorFrame(focus).marks.join('')).toContain(`tr-focus-${focus}`)
  })

  it('carries every number on the wide scene, in the order the page lists them', () => {
    expect(numbers(drawings.coastSection())).toStrictEqual(['1', '2', '3', '4'])
  })

  it('sets each number on a face of its own, which the page grows about its center on a phone', () => {
    expect(drawings.coastSection().marks.join('').match(/class="tm-pip-face"/gu)).toHaveLength(4)
  })

  it('runs the sea floor out along the datum, so no sliver of land shows above the dashed line', () => {
    expect(recorder.shoreline().at(-1)![1]).toBe(schemas.COAST.datum)
  })

  it('runs the pier in to the lip of the land it is built out from', () => {
    const deck  = carrying(elementsIn(drawings.coastSection().marks.join('')), 'class', 'tr-built').node
    const inner = Number(/H(-?[\d.]+)/u.exec(attributeOf(deck, 'd')!)![1])
    const lip   = recorder.shoreline().find(([x]) => x === inner)!
    expect(lip[1]).toBeGreaterThan(schemas.COAST.deck)
  })
})

describe('the plate and its staff', () => {
  it('shows the window a thumbnail cuts, and the whole plate otherwise', () => {
    const cut = recorder.plate('cut', [], { window: [10, 20, 30, 20] })
    expect(attributeOf(rootOf(cut), 'viewBox')).toBe('10 20 30 20')
    const whole = `0 0 ${schemas.PLATE.width} ${schemas.PLATE.height}`
    expect(attributeOf(rootOf(recorder.plate('whole', [])), 'viewBox')).toBe(whole)
  })

  it('stands no staff on a plate ruled by no ladder', () => {
    expect(recorder.staff(100, { ...schemas.PLATE, ladder: [] })).toStrictEqual([])
    expect(recorder.staff(100).length).toBeGreaterThan(1)
  })
})
