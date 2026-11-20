import { fmt, range }           from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { heroStrip }  from '../../../../lib/shared/front/strip/hero.ts'
import { of }         from '../../../../lib/shared/drawing/paint.ts'
import * as recorder  from '../../../../lib/shared/drawing/recorder.ts'
import { lanternsAt } from '../../../../lib/shared/front/strip/lanterns.ts'
import { SEA, STRIP } from '../../../../lib/shared/front/strip/schemas.ts'
import * as strip     from '../../../../lib/shared/front/strip/strip.ts'
import * as markup    from '../../../common/harness/markup.ts'
import { spread }     from '../../../common/harness/measure.ts'

const DRAWN  = markup.elementsIn(heroStrip())
const TIMES  = range(1 / 60, SEA.sweep * 2, 1 / 60)
const FRAMES = TIMES.map(strip.sweeping())

const jumpsIn = (values: readonly number[]): number[] =>
  values.slice(1).map((value, index) => Math.abs(value - values[index]!))

const swingAcross = (from: number, to: number): number =>
  spread(range(from, to, 8).flatMap(x => range(0, 6, 0.5).map(time => recorder.surfaceAt(x, time))))

describe('the strip', () => {
  it('spaces its passes evenly, each at a round position', () => {
    const at = recorder.passesAt()
    expect(at).toHaveLength(SEA.passes)
    expect(at.filter(x => x % 10 !== 0)).toStrictEqual([])
    expect(at.toSorted((a, b) => a - b)).toStrictEqual(at)
  })

  it('draws a pin for each crossing', () => {
    expect(markup.marked(DRAWN, of('pin'))).toHaveLength(recorder.passesAt().length)
  })

  it('gathers every lantern in the one group the season shows', () => {
    expect(markup.marked(DRAWN, of('lanterns'))).toHaveLength(1)
    expect(markup.marked(DRAWN, strip.hook('lantern'))).toHaveLength(STRIP.lanterns.at.length)
    expect(markup.nested(heroStrip(), of('lanterns'), strip.hook('lantern'))).toBe(true)
  })

  it('draws each lantern where it floats on the frame the drawing rests on', () => {
    const transforms = markup.marked(DRAWN, strip.hook('lantern'))
      .map(one => markup.attributeOf(one.node, 'transform')!)
    expect(transforms.filter(transform => !/^translate\([\d.]+ [\d.]+\) rotate\(-?[\d.]+\)$/u.test(transform))).toStrictEqual([])
    expect(transforms.map(transform => Number(/translate\(([\d.]+)/u.exec(transform)![1])))
      .toStrictEqual(lanternsAt().map(x => Number(fmt(x))))
  })

  it('writes every mark the page moves under the name the page finds it by', () => {
    expect(strip.HOOKS.filter(name => markup.marked(DRAWN, strip.hook(name)).length === 0)).toStrictEqual([])
  })

  it('rises and falls rather than running flat', () => {
    expect(spread(range(0, SEA.span, 40).map(x => recorder.surfaceAt(x, 0)))).toBeGreaterThan(5)
  })

  it('changes shape as it travels rather than sliding one profile along', () => {
    const reading = range(0, 600, 10)
    const apart   = range(0, 240, 5).map(shift =>
      Math.max(...reading.map(x => Math.abs(recorder.surfaceAt(x, 1.5) - recorder.surfaceAt(x - shift, 0)))))
    expect(Math.min(...apart)).toBeGreaterThan(1)
  })

  it('stands taller toward the near end, where the ground has shallowed', () => {
    expect(swingAcross(700, 940)).toBeGreaterThan(swingAcross(20, 260))
  })
})

describe('where the strip lays its marks', () => {
  it('ends the row of places on the gauge', () => {
    expect(recorder.passesAt().at(-1)).toBe(SEA.sensor)
  })

  it('rules the two lengths off one interval on from the gauge', () => {
    expect(strip.columnAt() - SEA.sensor).toBe(recorder.spacing())
  })

  it('stands the unknown beside the two lengths, nearer them than the next place would', () => {
    expect(strip.solveAt() - strip.columnAt()).toBeLessThan(recorder.spacing())
  })

  it('stands the dock on no piling, since the strip draws the lengths alone', () => {
    expect(markup.partsOf(DRAWN, of('built')).map(node => markup.attributeOf(node, 'd'))).toStrictEqual([
      expect.not.stringContaining('V')
    ])
  })
})

describe('the strip in motion', () => {
  it('holds a reading where it was taken, moving it only as a pass arrives', () => {
    const moved = jumpsIn(FRAMES.map(frame => frame.pins[4]!.y)).filter(jump => jump > 0.01)
    expect(moved).not.toHaveLength(0)
    expect(moved.length / FRAMES.length).toBeLessThan(0.35)
  })

  it.each(recorder.passesAt().map((x, index) => ({ index, x })))(
    'takes the reading at $x on the frame the track passes it, not when the beam first reaches it',
    ({ index, x }) => {
      const holding = strip.readings()
      let was       = 0
      const taken   = TIMES.findIndex(time => {
        was = strip.advance(holding, time, was)
        return holding[index]!.at === time
      })
      expect(taken).toBe(FRAMES.findIndex(frame => frame.reach >= x))
    }
  )

  it('stands the track where the pass has reached and begins it again each crossing', () => {
    const reaches = FRAMES.map(frame => frame.reach)
    expect(Math.min(...reaches)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...reaches)).toBeLessThanOrEqual(SEA.span)
    expect(Math.max(...jumpsIn(reaches))).toBeGreaterThan(SEA.span / 2)
  })

  it('brings the beam on at one edge and takes it off at the other', () => {
    const shown = FRAMES.map(frame => frame.shown)
    expect(Math.min(...shown)).toBeLessThan(0.3)
    expect(Math.max(...shown)).toBeCloseTo(1)
  })

  it('opens on a drawing that already carries a reading at every pass', () => {
    expect(DRAWN.map(one => markup.attributeOf(one.node, 'cy'))).not.toContain('0')
    expect(markup.marked(DRAWN, strip.hook('leg'))).toHaveLength(SEA.passes)
  })
})

describe('the strip at rest', () => {
  it.each(['beam', 'chain', 'lit'] as const)('draws its %s on a declared opacity', name => {
    const [part] = markup.partsOf(DRAWN, strip.hook(name))
    expect(markup.attributeOf(part!, 'opacity')).toMatch(/^var\(--tm-opacity-\d+\)$/u)
  })

  it('reaches the same frame by advancing the readings alone as by drawing every moment', () => {
    const held = strip.readings()
    const was  = TIMES.slice(0, -1).reduce((stood, time) => strip.advance(held, time, stood), 0)
    expect(strip.frameAt(held, TIMES.at(-1)!, was)).toStrictEqual(FRAMES.at(-1))
  })
})

describe('the beads a crossing leaves', () => {
  it('runs beads out from a crossing both ways and lets them give out', () => {
    const place = recorder.passesAt()[4]!
    const steps = FRAMES.map(frame => {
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

  it('fades every bead out rather than cutting it off', () => {
    const drops = FRAMES.slice(1).flatMap((frame, step) => frame.pins.flatMap((pin, place) =>
      pin.beads.map((bead, index) => FRAMES[step]!.pins[place]!.beads[index]!.shown - bead.shown)))
    expect(Math.max(...drops)).toBeLessThan(0.05)
  })

  it('brings every bead and halo up from nothing rather than switching it on', () => {
    const rises = FRAMES.slice(1).flatMap((frame, step) => frame.pins.flatMap((pin, place) => {
      const before = FRAMES[step]!.pins[place]!
      return [pin.shown - before.shown, ...pin.beads.map((bead, index) => bead.shown - before.beads[index]!.shown)]
    }))
    expect(Math.max(...rises)).toBeLessThan(0.2)
  })
})

/**
 * Every entry a group of the drawing names, once for each group naming it.
 */
const NAMED = DRAWN.flatMap(one => markup.attributeOf(one.node, 'data-entry')?.split(' ') ?? [])

/**
 * Every class the marks carry that a group gathering `entry` holds.
 */
const gatheredUnder = (entry: strip.KeyEntry): Set<string> => new Set(DRAWN
  .filter(one => one.above.some(above => markup.attributeOf(above, 'data-entry')?.split(' ').includes(entry)))
  .flatMap(one => markup.classesOf(one.node)))

describe('the marks each entry of the key names', () => {
  it.each([
    { entry: 'h',     holds: ['tm-above', 'tm-above-at', 'tm-h']                        },
    { entry: 'd',     holds: ['tm-below', 'tm-below-at', 'tm-d', 'tm-cone', 'tr-sensor'] },
    { entry: 'z',     holds: ['tr-unknown', 'tr-arrow-unknown', 'tr-sensor']            },
    { entry: 'place', holds: ['tm-bead', 'tm-halo', 'tm-leg', 'tm-pin', 'tm-shade']     },
    { entry: 'pass',  holds: ['tm-edge', 'tm-glow', 'tm-track', 'tm-wedge']             }
  ] as const)('gathers every mark the $entry entry names', ({ entry, holds }) => {
    expect([...gatheredUnder(entry)]).toStrictEqual(expect.arrayContaining([...holds]))
  })

  it('leaves the water, the datum, and the dock to no entry, so they stand whole under every one', () => {
    const named = new Set(strip.ENTRIES.flatMap(entry => [...gatheredUnder(entry)]))
    expect(['tm-trace', 'tm-body', 'tr-datum', 'tr-built'].filter(mark => named.has(mark))).toStrictEqual([])
  })

  it('names every entry the key sets out, and no other', () => {
    expect(new Set(NAMED)).toStrictEqual(new Set(strip.ENTRIES))
  })
})
