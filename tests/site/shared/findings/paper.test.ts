import { sum }                  from 'd3-array'
import { describe, expect, it } from 'vitest'

import * as papers    from '../../../../docs/.vitepress/lib/shared/findings/paper.ts'
import * as predicted from '../../../../docs/.vitepress/lib/shared/findings/predicted.ts'

describe('the paper a recorder draws on', () => {
  it('stands the pen at its own hour, seven tenths across', () => {
    const paper = papers.paperOf(false, 48, 'Eastport', 640)
    expect(paper.x(48)).toBe(paper.pen)
    expect(paper.pen).toBe(paper.left + 0.7 * (paper.right - paper.left))
    expect(paper.x(49) - paper.x(48)).toBeCloseTo(papers.hourWide(640))
  })

  it.each([
    ['full', false],
    ['compact', true]
  ] as const)('keeps every value in its own band on a %s paper', (_, compact) => {
    const paper                = papers.paperOf(compact, 48, 'Eastport', 640)
    const { less, tide, wave } = paper.bands
    const { most, range }      = predicted.MONTHS['Eastport']!
    expect(paper.tide(range / 2)).toBeGreaterThan(tide.top)
    expect(paper.wave(264.8)).toBeGreaterThan(wave.top)
    expect(paper.less(most)).toBeGreaterThan(less.top)
    expect(paper.less(-most)).toBeLessThan(less.top + less.tall)
  })

  it('stands shorter compact than full', () => {
    const [full, compact] = [false, true].map(each => papers.paperOf(each, 48, 'Eastport', 640).bands.tall)
    expect(compact!).toBeLessThan(full!)
  })

  it('reads the line at the largest miss off the same scale', () => {
    const paper = papers.paperOf(true, 0, 'Eastport', 640)
    expect(papers.mostAt(true, 'Eastport')).toBe(paper.less(predicted.MONTHS['Eastport']!.most))
  })

  it.each([
    [386, [-200, 0, 200]],
    [200, [-100, 0, 100]],
    [150, [-100, 0, 100]],
    [100, [0]],
    [90, [0]]
  ] as const)('marks a scale reaching %s', (tall, scale) => {
    expect(papers.scaleOf(tall)).toStrictEqual(scale)
  })
})

describe('the traces a recorder draws', () => {
  it('reads them from one hour until the next it reads', () => {
    expect(papers.fromOf(48)).toBe(6)
    expect(papers.fromOf(48.2)).toBe(6)
    expect(papers.fromOf(48.25)).toBe(6.25)
  })

  it('covers the paper in view, the tide the sum of its constituents', () => {
    const { less, tide, waves } = papers.tracesOf(6, 'Wells')
    expect([tide[0]![0], tide.at(-1)![0]]).toStrictEqual([5.75, 66.25])
    expect(tide[9]![1]).toBeCloseTo(sum(waves, trace => trace[9]![1]))
    expect(less[9]![1]).toBeCloseTo(predicted.missAt(tide[9]![0], 'Wells'))
  })

  it('cuts a trace at the pen and at the paper’s edges', () => {
    const paper             = papers.paperOf(false, 48, 'Wells', 640)
    const { tide }          = papers.tracesOf(papers.fromOf(48), 'Wells')
    const { ahead, behind } = papers.runOf(tide, paper, paper.tide)
    expect(behind).toMatch(/^M34 /u)
    expect(ahead).toContain(`L${paper.right} `)
    expect(behind).not.toContain(`L${paper.right} `)
  })
})
