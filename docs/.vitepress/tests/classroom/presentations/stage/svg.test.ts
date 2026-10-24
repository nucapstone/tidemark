// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import * as svg from '../../../../../classroom/presentations/stage/svg.ts'

describe('the stage’s own arithmetic', () => {
  it.each([
    { amount: 0,      want: '0'     },
    { amount: 0.1234, want: '0.123' },
    { amount: 1,      want: '1'     },
    { amount: -1,     want: '0'     },
    { amount: 2,      want: '1'     }
  ])('writes an opacity of $amount as $want, held between none and whole', ({ amount, want }) => {
    expect(svg.opacityOf(amount)).toBe(want)
  })

  it.each([
    { length: '2.5px', want: 2.5 },
    { length: '24px',  want: 24  },
    { length: '',      want: 0   }
  ])('reads a computed $length as $want pixels', ({ length, want }) => {
    expect(svg.pixels(length)).toBe(want)
  })

  it('turns a mark heading up by none and one heading right by a quarter turn', () => {
    expect([svg.bearing(0, -1), svg.bearing(1, 0)]).toStrictEqual([0, 90])
  })

  it('places a point by how far it stands along a line', () => {
    expect([svg.share([5, 5], [0, 0], [10, 10]), svg.share([0, 10], [0, 0], [10, 0])]).toStrictEqual([0.5, 0])
  })

  it('reads a flat run of coordinates as its points, a lone value left over', () => {
    expect(svg.pairsOf([1, 2, 3, 4, 5])).toStrictEqual([[1, 2], [3, 4]])
  })

  it('gives every id once and writes the stage’s units as shares of a layer', () => {
    expect(svg.uid('a')).not.toBe(svg.uid('a'))
    expect([svg.across(800), svg.down(300)]).toStrictEqual(['50.000%', '33.333%'])
  })
})

describe('the stage’s styles on a part', () => {
  it('leaves a whole opacity to the sheet and writes a part of one to the thousandth', () => {
    const part = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    svg.opacityTo(part, 0.4567)
    expect(part.style.opacity).toBe('0.457')
    svg.opacityTo(part, 1)
    expect(part.style.opacity).toBe('')
  })

  it('writes a style in hundredths only when they change, held at ten', () => {
    const part = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const last = new Int16Array(1).fill(-1)
    svg.setHundredths(part, 'stroke-width', 12, last, 0)
    expect(part.style.getPropertyValue('stroke-width')).toBe('10.00')
    part.style.setProperty('stroke-width', '3')
    svg.setHundredths(part, 'stroke-width', 10.001, last, 0)
    expect(part.style.getPropertyValue('stroke-width')).toBe('3')
  })
})

describe('the stage’s live drawing', () => {
  it('appends points to a shape, each moved in place as one of the shape’s own', () => {
    const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
    root.append(line)
    const [, end] = svg.pointed(line, 2)
    Object.assign(end!, { x: 3, y: 4 })
    expect([line.points.numberOfItems, line.points.getItem(1).x, line.points.getItem(1).y])
      .toStrictEqual([2, 3, 4])
  })

  it('sets a ramp in the stage’s units, a stop naming no class of its own fading the ground', () => {
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
    const made = svg.ramp('linearGradient', {}, [[0, 0], [1, 0.5, 'tk-white-stop']], defs)
    expect(made.getAttribute('gradientUnits')).toBe('userSpaceOnUse')
    expect([...made.children].map(stop => [stop.getAttribute('class'), stop.getAttribute('stop-opacity')]))
      .toStrictEqual([['tk-fade-stop', '0'], ['tk-white-stop', '0.5']])
  })

  it('sets a ramp in the units its attributes name, each stop taking the class the ramp is given', () => {
    const defs  = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
    const units = { gradientUnits: 'objectBoundingBox' }
    const made  = svg.ramp('radialGradient', units, [[0, 1]], defs, 'tk-stop-light')
    expect([made.getAttribute('gradientUnits'), made.firstElementChild!.getAttribute('class')])
      .toStrictEqual(['objectBoundingBox', 'tk-stop-light'])
  })
})
