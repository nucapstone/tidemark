import { describe, expect, it } from 'vitest'

import * as pairing from '../../../../docs/.vitepress/lib/shared/pairing/pairing.ts'

describe('the pairing drawing\'s readings', () => {
  it('reads the window the comparison pairs a pass within', () => {
    expect(pairing.WINDOW).toBe(30)
  })

  it.each([
    ['regular', 6, true],
    ['limit', 30, true],
    ['outage', 186, false]
  ] as const)('sets the readings around the pass in the %s case %i min apart', (which, gap, paired) => {
    expect(pairing.bracketOf(pairing.readingsOf(which))).toMatchObject({ gap, paired })
  })

  it('puts no reading at the pass itself', () => {
    expect(pairing.CASES.flatMap(pairing.readingsOf)).not.toContain(0)
  })

  it('interpolates the level at the pass on the line between its readings', () => {
    const bracket = pairing.bracketOf(pairing.readingsOf('limit'))
    const [low, high] = [pairing.levelAt(bracket.before), pairing.levelAt(bracket.after)].toSorted((a, b) => a - b)
    expect(pairing.pairedOf(bracket)).toBeGreaterThan(low!)
    expect(pairing.pairedOf(bracket)).toBeLessThan(high!)
    expect(pairing.pairedOf({ after: 3, before: -3, gap: 6, paired: true }))
      .toBeCloseTo((pairing.levelAt(-3) + pairing.levelAt(3)) / 2)
  })

  it('says whether the gap sits within the window', () => {
    expect(pairing.saidOf({ after: 15, before: -15, gap: 30, paired: true })).toBe('30 min apart, within 30, so the pass pairs')
    expect(pairing.saidOf({ after: 93, before: -93, gap: 186, paired: false }))
      .toBe('186 min apart, past 30, so the pass pairs with no level')
  })

  it.each([
    ['narrow', ['186 min apart, past 30,', 'so the pass pairs with no level']],
    ['wide', ['186 min apart, past 30, so the pass pairs with no level']]
  ] as const)('sets the sentence on the gap on the lines the %s layout breaks it onto', (layout, lines) => {
    expect(pairing.linesOf(pairing.bracketOf(pairing.readingsOf('outage')), pairing.TUNINGS[layout])).toStrictEqual(lines)
  })

  it('fits every reading and SWOT\'s height between the plot\'s top and bottom', () => {
    const y = pairing.yOf()
    const { above, bottom, top } = pairing.TUNINGS.wide
    const placed = [...pairing.readingsOf('regular').map(pairing.levelAt), pairing.levelAt(0) + above].map(y)
    expect(Math.min(...placed)).toBeGreaterThan(top)
    expect(Math.max(...placed)).toBeLessThan(bottom)
    expect(pairing.xOf(-pairing.TUNINGS.wide.reach, { ...pairing.TUNINGS.wide, width: 600 })).toBe(pairing.TUNINGS.wide.left)
  })
})
