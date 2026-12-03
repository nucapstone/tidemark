import { describe, expect, it } from 'vitest'

import { GRAPH }     from '../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as sheet    from '../../../../docs/.vitepress/lib/shared/analysis/sheet.ts'
import * as graphs   from '../../common/analysis/graphs.ts'
import * as markup   from '../../common/harness/markup.ts'

const heights = graphs.FETCHED.find(step => step.name === 'heights')!.process!

const drawn = (process: sheet.Process, width = GRAPH.open.width): markup.Held[] =>
  markup.elementsIn(`<svg>${sheet.sheetOf(process, width, GRAPH).marks(0, 0).join('')}</svg>`)

describe('the lines a sentence breaks into', () => {
  it('fits each line in the width at the advance it is read at', () => {
    const lines = sheet.wrapped('Gather the pixels within the search radius of the gauge', 60, 10, 0.5)
    expect(lines.filter(line => line.length > 12)).toStrictEqual([])
    expect(lines.join(' ')).toBe('Gather the pixels within the search radius of the gauge')
  })

  it('stands a word longer than a line alone on its own', () => {
    expect(sheet.wrapped('a collection_short_name b', 30, 10, 0.5)).toStrictEqual(['a', 'collection_short_name', 'b'])
  })

  it('breaks nothing into no lines at all', () => {
    expect(sheet.wrapped('', 100, 10, 0.5)).toStrictEqual([])
  })
})

describe('how a setting reads', () => {
  it.each([
    [5000, '5000'],
    ['median', 'median'],
    [['continental_water', 'open_ocean'], 'continental_water, open_ocean'],
    [null, 'none'],
    [false, 'false']
  ])('writes the default %j as %s', (value, words) => {
    expect(sheet.shown(value)).toBe(words)
  })

  it('writes a setting as its name beside its default', () => {
    expect(sheet.said({ default: 5000, name: 'radius_m' })).toBe('radius_m = 5000')
  })
})

describe('a step’s summary as its box tells it in the expanded view', () => {
  it('stands as tall as the lines its summary wraps to inside the pad', () => {
    const lines = sheet.wrapped(heights.summary, GRAPH.told.width - GRAPH.sheet.pad * 2, GRAPH.sheet.size, GRAPH.sheet.advance)
    expect(sheet.summaryOf(heights, GRAPH.told.width, GRAPH).height)
      .toBeCloseTo(lines.length * GRAPH.sheet.size * GRAPH.sheet.lead + GRAPH.sheet.pad * 2)
  })
})

describe('a step’s process as its open box lays it out', () => {
  it('stands as tall as everything it draws, its summary and every card inside it', () => {
    const laid  = sheet.sheetOf(heights, GRAPH.open.width, GRAPH)
    const boxes = markup.marked(drawn(heights), 'tr-dag-card')
      .map(one => Number(markup.attributeOf(one.node, 'y')) + Number(markup.attributeOf(one.node, 'height')))
    expect(Math.max(...boxes)).toBeLessThanOrEqual(laid.height)
    expect(Math.max(...boxes)).toBeGreaterThan(laid.height - GRAPH.sheet.pad * 2)
  })

  it('sets the branches of a split side by side, each as wide as the rest', () => {
    const cards = markup.marked(drawn(heights), 'tr-dag-card').slice(1, 3)
    const [one, two] = cards.map(card => ['x', 'y', 'width'].map(side => Number(markup.attributeOf(card.node, side))))
    expect(one![1]).toBe(two![1])
    expect(one![2]).toBe(two![2])
    expect(two![0]).toBeGreaterThan(one![0]! + one![2]!)
  })

  it('joins each operation to the next with one line and its head running down', () => {
    expect(markup.marked(drawn(heights), 'tr-dag-flow')).toHaveLength(heights.operations.length - 1)
  })

  it('grows taller as the box narrows and its sentences take more lines', () => {
    expect(sheet.sheetOf(heights, 200, GRAPH).height).toBeGreaterThan(sheet.sheetOf(heights, 400, GRAPH).height)
  })

  it('hangs every wrapped line of a point under the words after its bullet', () => {
    const long  = 'Pass the flag that marks a sample as usable on both sides of the swath'
    const point = { fetched: [], operations: [{ does: '', items: [long], runs: [], settings: [] }], summary: 'Holds.' }
    const words = markup.marked(drawn(point, 200), 'tr-dag-words')
    const xs    = words.map(one => Number(markup.attributeOf(one.node, 'x')))
    expect(words.length).toBeGreaterThan(1)
    expect(markup.textOf(words[0]!.node).startsWith('•')).toBe(true)
    xs.slice(1).forEach(x => { expect(x).toBeCloseTo(xs[0]! + GRAPH.sheet.size * GRAPH.sheet.advance * 2, 1) })
    const after = words.slice(1).map(one => markup.textOf(one.node))
    expect(after).toStrictEqual(after.map(text => text.trimStart()))
  })

  it('lays a process of one summary and no operation as that summary alone', () => {
    const lone = { fetched: [], operations: [], summary: 'Holds the gauges.' }
    expect(sheet.sheetOf(lone, GRAPH.open.width, GRAPH).height)
      .toBeCloseTo(GRAPH.sheet.size * GRAPH.sheet.lead + GRAPH.sheet.pad * 2)
  })
})
