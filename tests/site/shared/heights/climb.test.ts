import { describe, expect, it } from 'vitest'

import * as gauges from '../../../../docs/.vitepress/lib/shared/findings/gauges.ts'
import * as found  from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import * as climb  from '../../../../docs/.vitepress/lib/shared/heights/climb.ts'

const by = climb.by

const TRACE = gauges.TRACED.flatMap(one => one.passes)[0]!
const SEA   = climb.seaOf(found.standsOf(TRACE).heights)

describe('the climb of one pass', () => {
  it('splits the pass’s heights into the steps between them, each landing on the next height', () => {
    const [ellipsoid, frame, geoid, navd, swot] = found.standsOf(TRACE).heights
    expect(SEA).toStrictEqual({ F: frame - ellipsoid, H: swot, N: geoid - frame, S: ellipsoid, h2: geoid, navd })
    expect(SEA.S + SEA.F + SEA.N).toBeCloseTo(SEA.h2, 6)
  })

  it('names four beats, the last reading the pass’s height on NAVD 88 at 2010.0', () => {
    const beats = climb.beatsOf(SEA)
    expect(beats.map(beat => beat.name))
      .toStrictEqual(['SWOT measures', 'The frame moves', 'GEOID18 comes out', 'Back to 2010.0'])
    expect(beats.at(-1)!.reads).toBe(climb.cm(SEA.H))
    expect(beats[2]!.reads).toBe(climb.cm(SEA.navd))
    expect(beats[3]!.change).toBe(climb.cm(SEA.H - SEA.navd))
  })

  it('moves the zero from the ellipsoids to NAVD 88 and holds it there for the last beat', () => {
    const { c } = climb.geoOf('wide', 600, SEA)
    expect([0, 1, 2, 3].map(beat => climb.zeroAt(c, beat))).toStrictEqual([c.yI, c.yN, c.yD, c.yD])
  })
})

describe('the column the climb stands on', () => {
  it.for(['narrow', 'mid', 'wide'] as const)('stacks the surfaces top to bottom at the %s layout and leaves their gap out', tier => {
    const { c } = climb.geoOf(tier, 600, SEA)
    expect([c.yI, c.yN, c.foldA, c.foldB, c.deck, c.yD, c.bottom]).toStrictEqual(
      [c.yI, c.yN, c.foldA, c.foldB, c.deck, c.yD, c.bottom].toSorted((a, b) => a - b))
    expect(c.yW).toBeLessThanOrEqual(c.bottom)
    expect(c.folded).toBeCloseTo(-SEA.S - ((c.foldA - c.yI) + (c.yW - c.foldB)) / by(tier, 0.3, 0.34, 0.38), 6)
  })

  it('keeps the lengths in order across the drawing, the gauge clear of the last of them', () => {
    const g = climb.geoOf('wide', 600, SEA)
    expect([g.xc, g.xs, g.xf, g.xh, g.xg]).toStrictEqual([g.xc, g.xs, g.xf, g.xh, g.xg].toSorted((a, b) => a - b))
    expect(g.xe).toBeLessThanOrEqual(g.SW)
  })

  it('sets out at a phone’s, a tablet’s, and a desktop’s width', () => {
    expect([280, 529, 530, 819, 820].map(climb.tierOf)).toStrictEqual(['narrow', 'narrow', 'mid', 'mid', 'wide'])
  })
})

describe('the median steps the figure folds beneath it', () => {
  it('holds each gauge once, counting the passes the screen keeps', () => {
    expect(climb.USUAL.map(one => one.name)).toStrictEqual(gauges.TRACED.map(one => one.name))
    expect(climb.USUAL.map(one => one.passes))
      .toStrictEqual(gauges.TRACED.map(one => one.passes.filter(trace => !trace.screened).length))
  })
})
