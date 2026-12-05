import * as svg                 from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import * as circuit from '../../../../docs/.vitepress/lib/shared/orbit/circuit.ts'
import * as orbit   from '../../../../docs/.vitepress/lib/shared/orbit/orbit.ts'
import { ORBIT }    from '../../../../docs/.vitepress/lib/shared/orbit/schemas.ts'
import { SECTIONS } from '../../../../docs/.vitepress/lib/shared/site/registries.ts'
import * as markup  from '../../common/harness/markup.ts'

const MIDDLE: svg.Point = [ORBIT.size / 2, ORBIT.size / 2]
const NAMES             = SECTIONS.map(section => section.label)
const COUNT             = NAMES.length
const HELD              = markup.elementsIn(orbit.orbitPlate(NAMES, 'An orbit'))

/**
 * The one element the plate draws under the class `named`.
 */
const partOf = (named: string) => markup.partsOf(HELD, named)[0]!

/**
 * How far a point stands from the middle, beside its bearing from it in degrees
 * clockwise from three o'clock.
 */
const polar = ([x, y]: svg.Point): [radius: number, degrees: number] =>
  [svg.distance([x, y], MIDDLE), Math.atan2(y - MIDDLE[1], x - MIDDLE[0]) / svg.DEGREE]

/**
 * The one circle a ring's markup draws.
 */
const ringOf = (drawn: string) => markup.elementsIn(drawn)[0]!.node

describe('the orbit at rest', () => {
  it.each([
    { count: 2, part: 'tr-orbit-band'  },
    { count: 2, part: 'tr-orbit-swath' },
    { count: 1, part: 'tr-track'       }
  ])('draws every $part round the one middle of its square', ({ count, part }) => {
    expect(markup.partsOf(HELD, part).map(circle => markup.placed(circle, 'cx', 'cy')))
      .toStrictEqual(Array.from({ length: count }, () => MIDDLE))
  })

  it('stands the middle and every edge of each band on a whole pixel', () => {
    const edges = orbit.bands().flatMap(radius => [radius - ORBIT.swath / 2, radius + ORBIT.swath / 2])
    expect([...MIDDLE, ORBIT.track, ...edges].filter(value => !Number.isInteger(value))).toStrictEqual([])
  })

  it('sets the bands a gap either side of the track, each a swath wide', () => {
    const [inner, outer] = orbit.bands()
    expect([inner + ORBIT.swath / 2, outer - ORBIT.swath / 2]).toStrictEqual([
      ORBIT.track - ORBIT.gap, ORBIT.track + ORBIT.gap
    ])
    expect(markup.partsOf(HELD, 'tr-orbit-band').map(band => markup.placed(band, 'r', 'stroke-width')))
      .toStrictEqual(orbit.bands().map(radius => [radius, ORBIT.swath]))
  })

  it('stands the 404’s ink, rather than its type, on the middle every circle shares', () => {
    const [x, y]                           = markup.placed(partOf('tr-numeral'), 'x', 'y')
    const { ascent, descent, left, right } = ORBIT.ink
    expect((x! - left + x! + right) / 2).toBeCloseTo(MIDDLE[0], 1)
    expect((y! - ascent + y! + descent) / 2).toBeCloseTo(MIDDLE[1], 1)
  })

  it('marks this address beneath the 404, clear of its ink and of every swath', () => {
    const [ring, dot]    = ['here', 'here-dot'].map(part => partOf(`tr-${part}`))
    const [, y]          = markup.placed(partOf('tr-numeral'), 'x', 'y')
    const [inner]        = orbit.bands()
    const [across, down] = orbit.address()
    expect(markup.placed(ring!, 'cx', 'cy', 'r')).toStrictEqual([across, down, ORBIT.mark])
    expect(markup.placed(dot!, 'cx', 'cy')).toStrictEqual([across, down])
    expect([across, down, ORBIT.mark].filter(value => !Number.isInteger(value))).toStrictEqual([])
    expect(down - ORBIT.mark).toBeGreaterThan(y! + ORBIT.ink.descent)
    expect(down + ORBIT.mark).toBeLessThan(MIDDLE[1] + inner - ORBIT.swath / 2)
  })
})

describe('the parts a turn of the plate moves', () => {
  it('turns the swaths and the craft to the gap the craft rests in', () => {
    const turned = (['under', 'craft'] as const).map(part => partOf(orbit.hook(part)))
    expect(turned.map(part => markup.attributeOf(part, 'transform')))
      .toStrictEqual(turned.map(() => orbit.rotation(circuit.resting(COUNT))))
  })

  it('sets the craft on its track at three o’clock, where a turn of the plate carries it round', () => {
    const [craft] = markup.partsOf(HELD, 'tr-craft')
    expect(markup.numbersOf(markup.attributeOf(craft!, 'transform')))
      .toStrictEqual([MIDDLE[0] + ORBIT.track, MIDDLE[1]])
  })

  // Chromium notches a dash starting where its circle closes, at the join there.
  it.each([0, 1])('stands swath %i under the craft, clear of where its circle closes', index => {
    const swath       = markup.partsOf(HELD, 'tr-orbit-swath')[index]!
    const [dash, gap] = markup.numbersOf(markup.attributeOf(swath, 'stroke-dasharray'))
    const [turn]      = markup.numbersOf(markup.attributeOf(swath, 'transform'))
    const [offset]    = markup.placed(swath, 'stroke-dashoffset')
    const from        = 360 - offset!
    expect([dash! + gap!, dash]).toStrictEqual([360, ORBIT.sector])
    expect(from).toBeGreaterThan(0)
    expect(from + dash!).toBeLessThan(360)
    expect(circuit.turned(turn! + from + dash! / 2)).toBe(0)
  })

  it.each([
    { degrees: -30,     written: 'rotate(-30 280 280)'    },
    { degrees: 12.3456, written: 'rotate(12.35 280 280)'  },
    { degrees: -0.001,  written: 'rotate(0 280 280)'      }
  ])('turns $degrees about the middle, to a hundredth of a degree', ({ degrees, written }) => {
    expect(orbit.rotation(degrees)).toBe(written)
  })
})

describe('the stations', () => {
  it.each(NAMES.map((name, index) => ({ index, name })))(
    'stands $name round the orbit in reading order, on the band its turn falls to', ({ index, name }) => {
      const station           = markup.partsOf(HELD, 'tr-station')[index]!
      const drawnAt           = markup.numbersOf(markup.attributeOf(station, 'transform')) as [number, number]
      const [radius, degrees] = polar(drawnAt)
      expect(radius).toBeCloseTo(orbit.bands()[index % 2]!, 0)
      expect(circuit.turned(degrees - circuit.bearing(index, COUNT))).toBeCloseTo(0, 1)
      expect(markup.attributeOf(station, 'data-station')).toBe(`${index}`)
      expect(markup.attributeOf(station, 'aria-label')).toBe(`${index + 1}, ${name}`)
      expect(['role', 'tabindex'].map(named => markup.attributeOf(station, named)))
        .toStrictEqual(['button', '0'])
    })

  it('draws each station’s halo at the radius the pulse leaving it starts from', () => {
    expect(markup.partsOf(HELD, 'tr-halo').map(halo => markup.placed(halo, 'r')[0]))
      .toStrictEqual(NAMES.map(() => ORBIT.halo))
  })

  it('reaches a screen reader as a labeled group that keeps its stations', () => {
    expect(['role', 'aria-label', 'aria-hidden'].map(named => markup.attributeOf(HELD[0]!.node, named)))
      .toStrictEqual(['group', 'An orbit', undefined])
  })

  it('stands one for every section it is given, however many there are', () => {
    const more = markup.elementsIn(orbit.orbitPlate([...NAMES, 'Later'], 'An orbit'))
    expect(markup.partsOf(more, 'tr-station')).toHaveLength(COUNT + 1)
  })
})

describe('the rings the page draws on the plate', () => {
  it('spreads a reading from the halo of the station it read', () => {
    const ring   = ringOf(orbit.pulse(2, COUNT))
    const [x, y] = orbit.stations(COUNT)[2]!
    expect(markup.placed(ring, 'cx', 'cy', 'r'))
      .toStrictEqual([x, y, ORBIT.halo].map(value => Number(svg.fmt(value))))
    expect(markup.classesOf(ring)).toStrictEqual(['tr-pulse'])
  })

  it('draws the miss in on the mark for this address from the inner band’s nearest edge', () => {
    const [across, down, radius] = markup.placed(ringOf(orbit.miss()), 'cx', 'cy', 'r')
    expect([across, down]).toStrictEqual([...orbit.address()])
    expect(down! + radius!).toBe(MIDDLE[1] + orbit.bands()[0] - ORBIT.swath / 2)
  })
})
