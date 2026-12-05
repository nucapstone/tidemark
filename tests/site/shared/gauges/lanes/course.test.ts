import { describe, expect, it } from 'vitest'

import { Course } from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/course.ts'
import { Route }  from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/route.ts'

const ROUTE = new Route([
  { seat: 'look', step: 'look' },
  { seat: 'saved', step: 'saved', yes: true },
  { seat: 'refresh', step: 'refresh', yes: false }
])
/**
 * A course round three boxes 100 long each, with links 50 long between them.
 */
const COURSE = Course.along(ROUTE, key => ROUTE.has(key) ? 100 : 50)

describe('a course down a route', () => {
  it('lays each box’s round, then the link to the next, end to end', () => {
    expect(COURSE.parts.map(part => [part.key, part.from, part.rounds])).toStrictEqual([
      ['look', 0, true], ['look>saved', 100, false], ['saved', 150, true], ['saved>refresh', 250, false],
      ['refresh', 300, true]
    ])
  })

  it('runs as long as its parts together, a step for each box', () => {
    expect([COURSE.total, COURSE.steps]).toStrictEqual([400, 3])
  })

  it('gives each seat a step of its length and none between them where no drawing measures it', () => {
    const even = Course.even(ROUTE, 180)
    expect([even.total, even.part('look>saved')!.length]).toStrictEqual([540, 0])
  })

  it('holds a part by its key, and nothing by a key it lacks', () => {
    expect([COURSE.part('saved')!.from, COURSE.part('keep')]).toStrictEqual([150, undefined])
  })
})

describe('where the dot stands along it', () => {
  it.each([
    { key: undefined,    travelled: 0   },
    { key: 'look',       travelled: 60  },
    { key: 'look>saved', travelled: 120 },
    { key: undefined,    travelled: 400 }
  ])('runs along $key once it has come $travelled', ({ key, travelled }) => {
    expect(COURSE.at(travelled)?.key).toBe(key)
  })

  it.each([
    { drawn: 0,   travelled: 90  },
    { drawn: 0.5, travelled: 200 },
    { drawn: 1,   travelled: 300 }
  ])('draws $drawn of the round of saved once the dot has come $travelled', ({ drawn, travelled }) => {
    expect(COURSE.drawn(COURSE.part('saved')!, travelled)).toBe(drawn)
  })

  it.each([
    { reached: 0, travelled: 0   },
    { reached: 0, travelled: 149 },
    { reached: 1, travelled: 150 },
    { reached: 2, travelled: 400 }
  ])('has reached box $reached once it has come $travelled', ({ reached, travelled }) => {
    expect(COURSE.reached(travelled)).toBe(reached)
  })

  it('first reaches each seat where its round starts, and a seat it never takes at its head', () => {
    expect([COURSE.reaches('saved'), COURSE.reaches('keep')]).toStrictEqual([150, 0])
  })
})

describe('the strip’s steps along the course', () => {
  it.each([
    { step: 0,   travelled: -5  },
    { step: 0.5, travelled: 75  },
    { step: 1,   travelled: 150 },
    { step: 1.5, travelled: 275 },
    { step: 2,   travelled: 400 }
  ])('stands at step $step once the dot has come $travelled', ({ step, travelled }) => {
    expect(COURSE.stepAt(travelled)).toBe(step)
  })

  it.each([
    { step: 0.5, travelled: 75  },
    { step: 1.5, travelled: 275 },
    { step: 2,   travelled: 400 },
    { step: 9,   travelled: 400 }
  ])('places step $step $travelled down the course', ({ step, travelled }) => {
    expect(COURSE.lengthAt(step)).toBe(travelled)
  })

  it('stands at its only step all along a course round one box', () => {
    const one = Course.along(new Route([{ seat: 'look', step: 'look' }]), () => 100)
    expect([one.stepAt(50), one.lengthAt(0)]).toStrictEqual([0, 100])
  })

  it('draws a part no length long whole once the dot is past it', () => {
    const even = Course.even(ROUTE, 180)
    expect(even.drawn(even.part('look>saved')!, 181)).toBe(1)
  })
})
