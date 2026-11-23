import { describe, expect, it } from 'vitest'

import * as papers    from '../../../lib/shared/findings/paper.ts'
import * as predicted from '../../../lib/shared/findings/predicted.ts'

describe('the paper a recorder draws on', () => {
  it('stands the pen at its own hour, seven tenths across', () => {
    const paper = papers.paperOf('Eastport', 48, 640, false)
    expect(paper.x(48)).toBe(paper.pen)
    expect(paper.pen).toBe(paper.left + 0.7 * (paper.right - paper.left))
    expect(paper.x(49) - paper.x(48)).toBeCloseTo(papers.hourWide(640))
  })

  it('keeps every value in its own band, the compact paper shorter', () => {
    const [full, compact] = [false, true].map(each => papers.paperOf('Eastport', 48, 640, each))
    const { most, range } = predicted.MONTHS['Eastport']!
    for (const paper of [full!, compact!]) {
      const { less, tide, wave } = paper.bands
      expect(paper.tide(range / 2)).toBeGreaterThan(tide.top)
      expect(paper.wave(264.8)).toBeGreaterThan(wave.top)
      expect(paper.less(most)).toBeGreaterThan(less.top)
      expect(paper.less(-most)).toBeLessThan(less.top + less.tall)
    }
    expect(compact!.bands.tall).toBeLessThan(full!.bands.tall)
  })

  it('reads the line at the largest miss off the same scale', () => {
    const paper = papers.paperOf('Eastport', 0, 640, true)
    expect(papers.mostAt('Eastport', true)).toBe(paper.less(predicted.MONTHS['Eastport']!.most))
  })

  it.each([[386, [-200, 0, 200]], [150, [-100, 0, 100]], [90, [0]]] as const)('marks a scale reaching %s', (tall, scale) => {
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
    const { less, tide, waves } = papers.tracesOf('Wells', 6)
    expect([tide[0]![0], tide.at(-1)![0]]).toStrictEqual([5.75, 66.25])
    expect(tide[9]![1]).toBeCloseTo(waves.reduce((sum, trace) => sum + trace[9]![1], 0))
    expect(less[9]![1]).toBeCloseTo(predicted.missAt(tide[9]![0], 'Wells'))
  })

  it('cuts a trace at the pen and at the paper’s edges', () => {
    const paper             = papers.paperOf('Wells', 48, 640, false)
    const { tide }          = papers.tracesOf('Wells', papers.fromOf(48))
    const { ahead, behind } = papers.runOf(tide, paper, paper.tide)
    expect(behind).toMatch(/^M34 /u)
    expect(ahead).toContain(`L${paper.right} `)
    expect(behind).not.toContain(`L${paper.right} `)
  })
})
