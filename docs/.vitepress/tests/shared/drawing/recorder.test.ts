import { type Box, fmt }        from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { heroStrip }               from '../../../lib/shared/front/strip/hero.ts'
import * as recorder               from '../../../lib/shared/drawing/recorder.ts'
import * as schemas                from '../../../lib/shared/drawing/schemas.ts'
import { COMMITTED }               from '../../common/drawing/drawn.ts'
import { attributeOf, elementsIn } from '../../common/harness/markup.ts'

// A rect's own `x` and `y` are left out, since inside a translated group they are local to it.
const ACROSS = ['cx', 'x1', 'x2']
const DOWN   = ['cy', 'y1', 'y2']
/**
 * Every plate the site draws, as the markup it roots and the box it was built
 * over, with each committed figure written as the file `mise draw` commits.
 */
const PLATES: Record<string, { box: Box, markup: string }> = {
  ...Object.fromEntries(Object.entries(COMMITTED).map(([name, { drawing, file }]) =>
    [name, { box: drawing.box, markup: file }])),
  hero: { box: [0, 0, schemas.PLATE.width, schemas.PLATE.height], markup: heroStrip() }
}

const beyond = (value: number, low: number, span: number): boolean =>
  value < low - 1 || value > low + span + 1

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
    const { box, markup } = plate
    expect(markup.startsWith('<svg ')).toBe(true)
    expect(markup).not.toMatch(/NaN|undefined|null/u)
    expect(attributeOf(rootOf(markup), 'viewBox')).toBe(box.map(fmt).join(' '))
  })

  // A reference to a gradient resolves inside its own drawing, never against another on the page.
  it.each(Object.entries(PLATES))('%s resolves every reference it makes', (_, plate) => {
    const held  = elementsIn(plate.markup)
    const named = new Set(held.map(({ node }) => attributeOf(node, 'id')))
    const used  = held.flatMap(({ node }) => node.props.map(({ name }) => attributeOf(node, name)))
      .flatMap(value => [...String(value).matchAll(/url\(#([^)]+)\)/gu)].map(([, id]) => id))
    expect(used.filter(id => !named.has(id))).toStrictEqual([])
  })

  it.each(Object.entries(PLATES))('%s keeps every point inside the box it declares', (_, plate) => {
    const { box: [left, top, across, down], markup } = plate
    expect(strays(markup, ACROSS, left, across)).toStrictEqual([])
    expect(strays(markup, DOWN, top, down)).toStrictEqual([])
  })
})

describe('the water', () => {
  it('stands a run its own height either side of its level, a whole length from crest to crest', () => {
    const run = { height: 4, lag: 0, length: 110 }
    expect(recorder.wave(run.length / 4, run)).toBeCloseTo(run.height)
    expect(recorder.wave(run.length * 3 / 4, run)).toBeCloseTo(-run.height)
    expect(recorder.wave(run.length * 5 / 4, run)).toBeCloseTo(run.height)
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
