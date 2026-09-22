import { describe, expect, it } from 'vitest'

import { heroStrip } from '../../lib/shared/hero.ts'
import { SEA, passesAt, surfaceAt, sweptTo } from '../../lib/shared/recorder.ts'
import { type Frame, type Reading, frameAt, readings } from '../../lib/shared/strip.ts'
import { range } from '../../lib/shared/svg.ts'

/** How far the water moves over a stretch of the strip across a few seconds. */
const swingAcross = (from: number, to: number): number => {
  const heights = range(from, to, 8).flatMap(x => range(0, 6, 0.5).map(time => surfaceAt(x, time)))
  return Math.max(...heights) - Math.min(...heights)
}

/** Every frame of one whole crossing, with the readings carried between them. */
const crossing = (spans = 1): Frame[] => {
  const held: Reading[] = readings()
  let was = 0
  return range(1 / 60, SEA.sweep * spans, 1 / 60).map(time => {
    const frame = frameAt(held, time, was)
    was = sweptTo(time)
    return frame
  })
}

/** How far each value sits from the one before it. */
const jumpsIn = (values: readonly number[]): number[] =>
  values.slice(1).map((value, index) => Math.abs(value - values[index]!))

describe('the strip', () => {
  it('spaces its passes evenly and lands each one on a tick', () => {
    const at = passesAt()
    expect(at).toHaveLength(SEA.passes)
    expect(at.every(x => x % 10 === 0)).toBe(true)
    expect(at.toSorted((a, b) => a - b)).toStrictEqual(at)
  })

  it('draws a pin for each crossing', () => {
    expect([...heroStrip().matchAll(/class="[^"]*tr-pin/gu)]).toHaveLength(passesAt().length)
  })

  it('rises and falls rather than running flat', () => {
    const heights = range(0, SEA.span, 40).map(x => surfaceAt(x, 0))
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(5)
  })

  // Each run travels at the speed its own length earns it, so the runs separate as
  // they go and no shift along the strip maps one moment's surface onto a later one.
  it('changes shape as it travels rather than sliding one profile along', () => {
    const reading = range(0, 600, 10)
    const apart   = range(0, 240, 5).map(shift =>
      Math.max(...reading.map(x => Math.abs(surfaceAt(x, 1.5) - surfaceAt(x - shift, 0)))))
    expect(Math.min(...apart)).toBeGreaterThan(1)
  })

  it('stands taller toward the near end, where the ground has shallowed', () => {
    expect(swingAcross(700, 940)).toBeGreaterThan(swingAcross(20, 260))
  })
})

describe('the strip in motion', () => {
  it('holds a reading where it was taken, moving it only as a pass arrives', () => {
    const moved = jumpsIn(crossing(2).map(frame => frame.pins[4]!.y)).filter(jump => jump > 0.01)
    expect(moved).not.toHaveLength(0)
    expect(moved.length / (SEA.sweep * 2 * 60)).toBeLessThan(0.35)
  })

  // A reading being taken reads as something the water carries away, so the beads run
  // outward from the place both ways and give out rather than standing where they began.
  it('runs beads out from a crossing both ways and lets them give out', () => {
    const place = passesAt()[4]!
    const steps = crossing(2).map(frame => {
      const { beads } = frame.pins[4]!
      return {
        out   : Math.max(...beads.map(bead => Math.abs(bead.cx - place))),
        shown : Math.max(...beads.map(bead => bead.shown))
      }
    })
    expect(Math.max(...steps.map(step => step.out))).toBeGreaterThan(20)
    expect(Math.min(...steps.map(step => step.shown))).toBe(0)
    expect(Math.max(...steps.map(step => step.shown))).toBeGreaterThan(0.3)
  })

  // The pass crosses the plate once every sweep, so the track runs the width of it and
  // then begins again at the near edge rather than carrying on past it.
  it('stands the track where the pass has reached and begins it again each crossing', () => {
    const reaches = crossing(2).map(frame => frame.reach)
    expect(Math.min(...reaches)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...reaches)).toBeLessThanOrEqual(SEA.span)
    // One jump backward, which is the crossing beginning again at the near edge.
    expect(Math.max(...jumpsIn(reaches))).toBeGreaterThan(SEA.span / 2)
  })

  // The beam comes on at one edge and goes off at the other, so nothing jumps into the
  // plate at full strength the moment a crossing begins again.
  it('brings the beam on at one edge and takes it off at the other', () => {
    const shown = crossing().map(frame => frame.shown)
    expect(Math.min(...shown)).toBeLessThan(0.3)
    expect(Math.max(...shown)).toBeCloseTo(1)
  })

  it('opens on a drawing that already carries a reading at every pass', () => {
    const drawing = heroStrip()
    expect(drawing).not.toContain('cy="0"')
    expect([...drawing.matchAll(/class="[^"]*tm-leg/gu)]).toHaveLength(SEA.passes)
  })
})
