import { fixed, smoothstep, xy } from '@tidemark/kit/drawing'
import { describe, expect, it }  from 'vitest'

import { PLAYHEADS }              from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }                  from '../../../../lib/shared/front/cycle/cycle.ts'
import { Frame }                  from '../../../../lib/shared/front/cycle/frame.ts'
import { Layout }                 from '../../../../lib/shared/front/cycle/layout.ts'
import { Ruler }                  from '../../../../lib/shared/front/cycle/ruler.ts'
import * as schemas               from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NAMES, NETWORK } from '../../../common/front/cycle.ts'
import * as markup                from '../../../common/harness/markup.ts'

const RULER   = new Ruler(NETWORK, 640)
const FIRST   = NETWORK.flights[0]!
const POINTED = NETWORK.most[0]!
/**
 * A moment in the stretch before the third pass, long after the second's rings
 * have landed and before the third's lines set off.
 */
const QUIET   = NETWORK.flights[2]!.day - schemas.SETTLING.fan.lead - 0.01

/**
 * Every element one of a frame's layers draws, with the class and the
 * attribute a test reads off it.
 */
const drawn = (layer: string, named: string): string[] =>
  markup.elementsIn(layer).map(({ node }) => markup.attributeOf(node, named) ?? '')

/**
 * Each mark a layer draws, as the place it marks beside the ink it takes.
 */
const ink = (layer: string): (string | undefined)[][] => markup.elementsIn(layer)
  .map(({ node }) => [markup.attributeOf(node, 'data-station'), markup.attributeOf(node, 'opacity')])

/**
 * The ink of each mark in a layer that names the place it stands for.
 */
const stationed = (layer: string): (string | undefined)[][] =>
  ink(layer).filter(([station]) => station !== undefined)

/**
 * The parts of a widget laid out with the plate drawn at `scale` pixels to a
 * unit, which a layout reads, since no page lays the widget out here.
 */
const scaled = (scale: number) => ({
  box     : { getBoundingClientRect: () => ({ height: 600, left: 0, top: 0, width: 1000 }) },
  drawing : {
    getBoundingClientRect : () => ({ height: 400 * scale, left: 0, top: 0, width: 640 * scale }),
    getScreenCTM          : () => ({ a: scale, e: 0, f: 0 })
  },
  ruled   : { getBoundingClientRect: () => ({ height: 106, left: 0, top: 0, width: 640 }) }
}) as unknown as Parameters<typeof Layout.measured>[2]

const framed = (moment: ConstructorParameters<typeof Frame>[2] = {}) => new Frame(NETWORK, LAYOUT, moment)

/**
 * The first ring a frame drawn `time` days into the cycle carries.
 */
const firstRing = (time: number) =>
  markup.elementsIn(framed({ cycle: new Cycle(NETWORK, time) }).rings)[0]!.node

/**
 * The radius and the opacity of the first ring a frame drawn `time` days into
 * the cycle carries.
 */
const ringReadings = (time: number): number[] =>
  ['r', 'stroke-opacity'].map(name => Number(markup.attributeOf(firstRing(time), name)))

/**
 * Every count a frame drawn `time` days into the cycle raises beside a place.
 */
const talliesAt = (time: number) => markup.elementsIn(framed({ cycle: new Cycle(NETWORK, time) }).tallies)

/**
 * How far down the plate the first pass's count stands `age` days after the
 * pass.
 */
const tallyHeight = (age: number): number => Number(
  markup.attributeOf(markup.carrying(talliesAt(FIRST.day + age), 'data-station', FIRST.covers[0]!).node, 'y')
)

/**
 * The first line a frame drawn `time` days into the cycle fans out, as the
 * points its curve runs through beside its opacity.
 */
const lineReadings = (time: number): { opacity: number, points: number[] } => {
  const [line] = markup.elementsIn(framed({ cycle: new Cycle(NETWORK, time) }).fan(RULER))
  return {
    opacity : Number(markup.attributeOf(line!.node, 'opacity')),
    points  : markup.numbersOf(markup.attributeOf(line!.node, 'd'))
  }
}

/**
 * A frame drawn `time` days into the cycle where the ruler marks the day by
 * `playhead`, or by its bar where none is given.
 */
const headed = (time: number, playhead?: schemas.Ruling['playhead']): Frame =>
  new Frame(NETWORK, LAYOUT, { cycle: new Cycle(NETWORK, time) }, schemas.headed(playhead))

/**
 * The classes of what a frame drawn `time` days into the cycle lays over the
 * whole widget, where the ruler marks the day by `playhead`.
 */
const over = (time: number, playhead?: schemas.Ruling['playhead']): Set<string> =>
  markup.marksIn(headed(time, playhead).fan(RULER))

describe('the frame while nothing moves', () => {
  const frame = framed()

  it('draws every place’s dot, a halo around each in the gap, and every ring settled at its own radius', () => {
    expect(drawn(frame.dots, 'data-station')).toStrictEqual(NETWORK.places.map(place => place.station))
    expect(drawn(frame.gaps, 'data-station')).toStrictEqual(NETWORK.gapped.map(place => place.station))
    expect(drawn(frame.rings, 'r').toSorted()).toStrictEqual(new Cycle(NETWORK, 0, 0).rings
      .map(ring => String(Number(LAYOUT.ring(ring.order).toFixed(1)))).toSorted())
  })

  it('draws no tally, no fan, and no cursor', () => {
    expect([frame.tallies, frame.fan(RULER), frame.ruled(RULER).includes('tm-cycle-cursor')])
      .toStrictEqual(['', '', false])
  })
})

describe('the frame for a place pointed at', () => {
  it('keeps the place’s marks at full ink and sets every other back', () => {
    const frame = framed({ cycle: new Cycle(NETWORK, FIRST.day), pointed: POINTED })
    expect(ink(frame.dots).filter(([, opacity]) => opacity === undefined))
      .toStrictEqual([[POINTED.station, undefined]])
    expect(new Set(ink(frame.rings).filter(([station]) => station !== POINTED.station).map(([, opacity]) => opacity)))
      .toStrictEqual(new Set([String(schemas.SETTLING.marks.dim)]))
  })

  it('draws every ring settled, holding the cycle it was running, and says what the card says of the place', () => {
    const frame = framed({ cycle: new Cycle(NETWORK, FIRST.day), pointed: POINTED })
    expect(markup.elementsIn(frame.rings)).toHaveLength(NETWORK.ringed.length)
    expect([frame.said.words.band, frame.fan(RULER), frame.tallies]).toStrictEqual(['Pointed at', '', ''])
  })
})

describe('the frame for a place the keyboard’s focus holds', () => {
  it('seats that place’s dot alone, and sets every other back as pointing does', () => {
    const { dots } = framed({ focused: true, pointed: POINTED })
    const seated   = markup.marked(markup.elementsIn(dots), 'tm-cycle-held')
    expect([seated.length, markup.nested(dots, 'tm-cycle-held', 'tm-pin-seat')]).toStrictEqual([1, true])
    expect(stationed(dots)).toStrictEqual(stationed(framed({ pointed: POINTED }).dots))
  })

  it('seats nothing where a pointer, not the focus, holds the place', () => {
    expect(framed({ pointed: POINTED }).dots).not.toContain('tm-cycle-held')
  })
})

describe('a ring as the cycle runs', () => {
  it('draws a ring as it lands wider and fainter than it settles', () => {
    const landing = ringReadings(FIRST.day + 0.2)
    const settled = ringReadings(FIRST.day + schemas.SETTLING.rings.arrive)
    expect(landing[0]).toBeGreaterThan(settled[0]!)
    expect(landing[1]).toBeLessThan(settled[1]!)
  })

  it.each([
    {
      at   : FIRST.day + schemas.SETTLING.rings.arrive / 2,
      is   : Number(fixed(smoothstep(schemas.SETTLING.rings.ink / 2), 3)),
      read : 'stroke-opacity',
      said : 'inks a ring in faster than it drifts in, nearly full halfway through its arrival'
    },
    {
      at   : NETWORK.length - schemas.SETTLING.rings.leave / 2,
      is   : expect.closeTo(LAYOUT.ring(0) * (1 + schemas.SETTLING.rings.carry / 2), 0),
      read : 'r',
      said : 'carries a settled ring out past its own radius halfway through the close'
    }
  ])('$said', ({ at, is, read }) => {
    const [ring] = markup.elementsIn(framed({ cycle: new Cycle(NETWORK, at) }).rings)
    expect(Number(markup.attributeOf(ring!.node, read))).toStrictEqual(is)
  })

  it('draws no ring before it lands, and carries every ring off as the cycle closes', () => {
    expect(framed({ cycle: new Cycle(NETWORK, FIRST.day - 0.01) }).rings).toBe('')
    expect(framed({ cycle: new Cycle(NETWORK, NETWORK.length - 1e-6, 0) }).rings).toBe('')
  })
})

describe('a count as the cycle runs', () => {
  it('raises a count beside a place as its ring lands, and lets it fade', () => {
    expect(talliesAt(FIRST.day + 0.1).map(({ node }) => markup.attributeOf(node, 'data-station')))
      .toContain(FIRST.covers[0])
    expect(talliesAt(QUIET)).toHaveLength(0)
  })

  it('lifts a count up the plate as its ring ages', () => {
    expect(tallyHeight(1)).toBeLessThan(tallyHeight(0.2))
  })

  it('raises the count of rings a place has taken so far this cycle', () => {
    const second = NETWORK.flightsOver(POINTED)[1]!
    const cycle  = new Cycle(NETWORK, second.landing(POINTED.station, schemas.SETTLING.fan.spread) + 0.05)
    expect(framed({ cycle }).tallies).toMatch(new RegExp(`data-station="${POINTED.station}"[^>]*>2</text>`, 'u'))
  })
})

describe('the fan as the cycle runs', () => {
  it('fans a line from the pass’s pin to each place before its ring lands, and lets it fade after', () => {
    const fan = (time: number) => markup.elementsIn(framed({ cycle: new Cycle(NETWORK, time) }).fan(RULER))
    const { lead } = schemas.SETTLING.fan
    expect(fan(FIRST.day - lead / 2).length).toBeGreaterThan(0)
    expect(fan(FIRST.day - lead - 0.01)).toHaveLength(0)
    expect(fan(QUIET)).toHaveLength(0)
    const [line] = fan(FIRST.day - lead / 2)
    expect(markup.attributeOf(line!.node, 'd')!.startsWith(`M${xy(RULER.pin(FIRST))} Q`)).toBe(true)
  })

  it('bends each line through a point straight over its pin, so it leaves the pin upright', () => {
    const [line]              = markup.elementsIn(framed({ cycle: new Cycle(NETWORK, FIRST.day) }).fan(RULER))
    const [from, , turn, , to] = markup.numbersOf(markup.attributeOf(line!.node, 'd'))
    expect([turn, to === from]).toStrictEqual([from, false])
  })

  it('draws each line on from its pin as it sets off, and fades it once its ring has landed', () => {
    const { fade, lead, opacity }    = schemas.SETTLING.fan
    const [setting, landing, fading] = [
      lineReadings(FIRST.day - lead * 0.75), lineReadings(FIRST.day), lineReadings(FIRST.day + fade / 2)
    ]
    expect([setting.points.slice(-2), landing.opacity, fading.opacity < opacity])
      .toStrictEqual([expect.not.arrayContaining(landing.points.slice(-2)), opacity, true])
  })

  it('draws a line set off partway as the part of its whole curve up to the share it has reached', () => {
    const { lead }         = schemas.SETTLING.fan
    const time             = FIRST.day - lead * 0.75
    const [from, turn, to] = [0, 2, 4].map(at => lineReadings(FIRST.day).points.slice(at, at + 2))
    const share            = smoothstep((new Cycle(NETWORK, time).rings[0]!.line + lead) / lead)
    const along            = (index: number): number =>
      (1 - share) ** 2 * from![index]! + 2 * share * (1 - share) * turn![index]! + share ** 2 * to![index]!
    expect(lineReadings(time).points.slice(-2))
      .toStrictEqual([expect.closeTo(along(0), 1), expect.closeTo(along(1), 1)])
  })
})

describe('the fan across the loop', () => {
  it('sets the first pass’s lines off in the close of the lap before, so none starts partway', () => {
    const early = NETWORK.length - (schemas.SETTLING.fan.lead - FIRST.day) / 2
    expect(FIRST.day).toBeLessThan(schemas.SETTLING.fan.lead)
    expect(markup.elementsIn(framed({ cycle: new Cycle(NETWORK, early) }).fan(RULER)).length).toBeGreaterThan(0)
    expect(markup.elementsIn(framed({ cycle: new Cycle(NETWORK, early, 0) }).fan(RULER)).length).toBeGreaterThan(0)
  })

  it('carries a line set off late in one lap across the wrap, and ends its fade on its own timing', () => {
    const late  = new Cycle(NETWORK, 0).rings.toSorted((one, other) => one.landing - other.landing).at(-1)!
    const ends  = [`M${xy(RULER.pin(NETWORK.flight(late.number)))} `, ` ${xy(NETWORK.plate.at(late.place))}`]
    const shade = (time: number, lap: number) => markup.elementsIn(framed({ cycle: new Cycle(NETWORK, time, lap) })
      .fan(RULER))
      .map(({ node }) => [markup.attributeOf(node, 'd')!, Number(markup.attributeOf(node, 'opacity'))] as const)
      .filter(([d]) => d.startsWith(ends[0]!))
      .filter(([d]) => d.endsWith(ends[1]!))
      .map(([, opacity]) => opacity)
    const faded = late.landing + schemas.SETTLING.fan.fade - NETWORK.length
    const [before, after] = [shade(NETWORK.length - 0.005, 2)[0]!, shade(0.005, 3)[0]!]
    expect([after > 0, after < before]).toStrictEqual([true, true])
    expect([shade(faded + 0.01, 3), shade(0.005, 1)]).toStrictEqual([[], []])
  })

  it('fans no line as the opening lap’s close begins, whose rings the page drew settled', () => {
    expect(framed({ cycle: Cycle.closing(NETWORK) }).fan(RULER)).toBe('')
  })
})

describe('what a take of the craft draws', () => {
  it.each(Object.values(PLAYHEADS))('draws the $paint take as a pass flies, none while quiet', playhead => {
    const [paint] = markup.elementsIn(headed(FIRST.day, playhead).swaths(NAMES))
    const still   = new Frame(NETWORK, LAYOUT, {}, schemas.headed(playhead))
    const quiet   = headed(QUIET, playhead).swaths(NAMES)
    expect([markup.attributeOf(paint!.node, 'class'), quiet, still.swaths(NAMES)])
      .toStrictEqual([`tm-cycle-${playhead.paint}`, '', ''])
  })

  it.each([
    ['bar', undefined, ['tm-cycle-fan']],
    ['hatch', PLAYHEADS.hatch, ['tm-cycle-fan']],
    ['sweep', PLAYHEADS.sweep, ['tm-cycle-sweep', 'tm-cycle-tether']],
    ['grid', PLAYHEADS.grid, []]
  ] as const)('draws the %s’s own lines over the widget, no swaths for the bar', (_, playhead, lines) => {
    expect([[...over(FIRST.day, playhead)], headed(FIRST.day).swaths(NAMES)]).toStrictEqual([[...lines], ''])
  })
})

describe('reaching a place on the frame', () => {
  it('reaches as far on the plate as the pixels it is given span at the layout’s scale', () => {
    const at    = NETWORK.plate.at(POINTED)
    const twice = new Frame(NETWORK, Layout.measured(NETWORK.plate, RULER, scaled(0.5)), {})
    expect([framed().reached([at[0] + 6, at[1]], 5), twice.reached([at[0] + 6, at[1]], 5)])
      .toStrictEqual([undefined, POINTED])
  })
})
