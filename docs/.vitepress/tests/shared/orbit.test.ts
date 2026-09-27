import { describe, expect, it } from 'vitest'

import * as orbit     from '../../lib/shared/orbit.ts'
import { ORBIT }      from '../../lib/shared/orbit-schemas.ts'
import type { Point } from '../../lib/shared/svg.ts'
import * as markup    from '../common/markup.ts'
import { INK }        from '../common/measure.ts'

const MIDDLE = orbit.middle()
const NAMES  = ['Background', 'Sources', 'Related Work', 'Methods', 'Reference', 'Reproduce']
const HELD   = markup.elementsIn(orbit.orbitPlate(NAMES, 'An orbit'))

/**
 * How far a point stands from the middle, beside its bearing from it.
 */
const polar = (point: Point): [radius: number, degrees: number] =>
  [Math.hypot(point[0] - MIDDLE[0], point[1] - MIDDLE[1]), orbit.bearingOf(point)]

describe('the orbit at rest', () => {
  it.each([
    { count: 2, part: 'tm-orbit-band'  },
    { count: 2, part: 'tm-orbit-wake'  },
    { count: 2, part: 'tm-orbit-swath' },
    { count: 1, part: 'tr-track'       }
  ])('draws every $part round the one middle of its square', ({ count, part }) => {
    expect(markup.partsOf(HELD, part).map(circle => markup.placed(circle, 'cx', 'cy')))
      .toStrictEqual(Array.from({ length: count }, () => MIDDLE))
  })

  it('stands the middle and every edge of each band on a whole pixel', () => {
    const edges = orbit.bands().flatMap(radius => [radius - ORBIT.swath / 2, radius + ORBIT.swath / 2])
    expect([...MIDDLE, ORBIT.track, ...edges].every(Number.isInteger)).toBe(true)
  })

  it('sets the bands a gap either side of the track, each a swath wide', () => {
    const [inner, outer] = orbit.bands()
    expect([inner + ORBIT.swath / 2, outer - ORBIT.swath / 2]).toStrictEqual([
      ORBIT.track - ORBIT.gap, ORBIT.track + ORBIT.gap
    ])
    expect(markup.partsOf(HELD, 'tm-orbit-band').map(band => markup.placed(band, 'r', 'stroke-width')))
      .toStrictEqual(orbit.bands().map(radius => [radius, ORBIT.swath]))
  })

  it('marks this address beneath the 404, clear of its ink and of every swath', () => {
    const [ring, dot]    = ['tm-orbit-here-ring', 'tm-orbit-here-dot'].map(part => markup.partsOf(HELD, part)[0]!)
    const [, y]          = orbit.centered(INK, MIDDLE)
    const [inner]        = orbit.bands()
    const [across, down] = orbit.address()
    expect(markup.placed(ring!, 'cx', 'cy', 'r')).toStrictEqual([across, down, ORBIT.mark])
    expect(markup.placed(dot!, 'cx', 'cy')).toStrictEqual([across, down])
    expect([across, down, ORBIT.mark].every(Number.isInteger)).toBe(true)
    expect(down - ORBIT.mark).toBeGreaterThan(y + INK.actualBoundingBoxDescent)
    expect(down + ORBIT.mark).toBeLessThan(MIDDLE[1] + inner! - ORBIT.swath / 2)
  })

  it('writes the 404 on the middle, until its face loads and it is set by its ink', () => {
    const [numeral] = markup.partsOf(HELD, 'tm-orbit-numeral')
    expect(markup.placed(numeral!, 'x', 'y')).toStrictEqual([...MIDDLE])
    expect(markup.attributeOf(numeral!, 'text-anchor')).toBe('middle')
  })

})

describe('the parts a turn of the plate moves', () => {
  it('sets the craft on its track at three o’clock, where a turn of the plate carries it round', () => {
    const [craft] = markup.partsOf(HELD, 'tr-craft')
    expect(markup.numbersOf(markup.attributeOf(craft!, 'transform')))
      .toStrictEqual([MIDDLE[0] + ORBIT.track, MIDDLE[1]])
  })

  it('starts each wake empty, turned to the gap where every lap begins', () => {
    expect(markup.partsOf(HELD, 'tm-orbit-wake').map(wake => [
      markup.attributeOf(wake, 'stroke-dasharray'), markup.numbersOf(markup.attributeOf(wake, 'transform'))[0]
    ])).toStrictEqual(orbit.bands().map(() => ['0 360', orbit.resting(NAMES.length)]))
  })

  // Chromium notches a dash starting where its circle closes, at the join there.
  it.each([0, 1])('stands swath %i under the craft, clear of where its circle closes', index => {
    const swath       = markup.partsOf(HELD, 'tm-orbit-swath')[index]!
    const [dash, gap] = markup.numbersOf(markup.attributeOf(swath, 'stroke-dasharray'))
    const [turn]      = markup.numbersOf(markup.attributeOf(swath, 'transform'))
    const [offset]    = markup.placed(swath, 'stroke-dashoffset')
    const from        = 360 - offset!
    expect([dash! + gap!, dash]).toStrictEqual([360, ORBIT.sector])
    expect(from).toBeGreaterThan(0)
    expect(from + dash!).toBeLessThan(360)
    expect(orbit.turned(turn! + from + dash! / 2)).toBe(0)
  })
})

describe('the stations', () => {
  it.each(NAMES.map((name, index) => ({ index, name })))(
    'stands $name round the orbit in reading order, on the band its turn falls to', ({ index, name }) => {
      const station           = markup.partsOf(HELD, 'tm-orbit-station')[index]!
      const drawnAt           = markup.numbersOf(markup.attributeOf(station, 'transform')) as [number, number]
      const [radius, degrees] = polar(drawnAt)
      expect(radius).toBeCloseTo(orbit.bands()[index % 2]!, 0)
      expect(orbit.turned(degrees - orbit.bearing(index, NAMES.length))).toBeCloseTo(0, 1)
      expect(markup.attributeOf(station, 'data-station')).toBe(`${index}`)
      expect(markup.attributeOf(station, 'aria-label')).toBe(`${index + 1}, ${name}`)
      expect(['role', 'tabindex'].map(named => markup.attributeOf(station, named)))
        .toStrictEqual(['button', '0'])
    })

  it('draws each station’s halo at the radius the pulse leaving it starts from', () => {
    expect(markup.partsOf(HELD, 'tr-halo').map(halo => markup.placed(halo, 'r')[0]))
      .toStrictEqual(NAMES.map(() => ORBIT.halo))
  })

  it('stands the first at twelve o’clock and spreads the rest evenly round', () => {
    expect(NAMES.map((_, index) => orbit.bearing(index, NAMES.length)))
      .toStrictEqual([-90, -30, 30, 90, 150, 210])
  })

  it('reaches a screen reader as a labeled group that keeps its stations', () => {
    expect(['role', 'aria-label', 'aria-hidden'].map(named => markup.attributeOf(HELD[0]!.node, named)))
      .toStrictEqual(['group', 'An orbit', undefined])
  })

  it('stands one for every section it is given, however many there are', () => {
    const more = markup.elementsIn(orbit.orbitPlate([...NAMES, 'Later'], 'An orbit'))
    expect(markup.partsOf(more, 'tm-orbit-station')).toHaveLength(NAMES.length + 1)
  })

  it('rests the craft halfway between the last station and the first', () => {
    expect(orbit.resting(NAMES.length)).toBe(-120)
  })
})

describe('reading a station', () => {
  it.each(NAMES.map((_, index) => index))('reads station %i under the craft, a turn on or back', index => {
    const bearing = orbit.bearing(index, NAMES.length)
    const angles  = [bearing, bearing + 360, bearing + 720, bearing - 720]
    expect(angles.map(angle => orbit.readAt(angle, NAMES.length))).toStrictEqual(angles.map(() => index))
  })

  it('reads a station only while it stands inside the sector under the craft', () => {
    const edge = orbit.bearing(0, NAMES.length) + ORBIT.sector / 2
    expect([orbit.readAt(edge - 0.01, NAMES.length), orbit.readAt(edge + 0.01, NAMES.length)])
      .toStrictEqual([0, null])
  })

  it('reads nothing in the gap where the craft rests', () => {
    expect(orbit.readAt(orbit.resting(NAMES.length), NAMES.length)).toBeNull()
  })
})

describe('pointAt and bearingOf', () => {
  it.each([-90, 0, 45, 179])('finds the bearing %i again from the point standing on it', degrees => {
    expect(orbit.bearingOf(orbit.pointAt(degrees, ORBIT.track))).toBeCloseTo(degrees)
  })

  it('stands a point at three o’clock the radius to the right of the middle', () => {
    expect(orbit.pointAt(0, ORBIT.track)).toStrictEqual([MIDDLE[0] + ORBIT.track, MIDDLE[1]])
  })
})

describe('rotation', () => {
  it.each([
    { degrees: -30,     written: 'rotate(-30 280 280)'    },
    { degrees: 12.3456, written: 'rotate(12.35 280 280)'  },
    { degrees: -0.001,  written: 'rotate(0 280 280)'      }
  ])('turns $degrees about the middle, to a hundredth of a degree', ({ degrees, written }) => {
    expect(orbit.rotation(degrees)).toBe(written)
  })
})

describe('turned', () => {
  it.each([
    { degrees: 10,   expected: 10   },
    { degrees: 190,  expected: -170 },
    { degrees: -190, expected: 170  },
    { degrees: 730,  expected: 10   },
    { degrees: -730, expected: -10  },
    { degrees: 180,  expected: -180 }
  ])('brings $degrees into the half turn either side, as $expected', ({ degrees, expected }) => {
    expect(orbit.turned(degrees)).toBe(expected)
  })
})

describe('centered', () => {
  it('stands a text’s measured ink, rather than its type, on the point it is given', () => {
    const [x, y] = orbit.centered(INK, MIDDLE)
    const across = [x - INK.actualBoundingBoxLeft, x + INK.actualBoundingBoxRight]
    const down   = [y - INK.actualBoundingBoxAscent, y + INK.actualBoundingBoxDescent]
    expect((across[0]! + across[1]!) / 2).toBeCloseTo(MIDDLE[0], 9)
    expect((down[0]! + down[1]!) / 2).toBeCloseTo(MIDDLE[1], 9)
  })
})
