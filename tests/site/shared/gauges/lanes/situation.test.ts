import { describe, expect, it } from 'vitest'

import { PLAN }                                     from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/plan.ts'
import type { Route }                               from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/route.ts'
import { EVERYDAY, type Facts, Situation, askable } from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/situation.ts'
import { STEPS }                                    from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/steps.ts'

/**
 * Every set of facts a gauge can present, each fact holding or not.
 */
const EVERY: Facts[] = Array.from({ length: 2 ** Object.keys(EVERYDAY).length }, (_, bits) => ({
  ...EVERYDAY,
  ...Object.fromEntries(Object.keys(EVERYDAY).map((fact, index) => [fact, Boolean(bits >> index & 1)]))
}))

const situated = (facts: Partial<Facts> = {}): Situation => new Situation({ ...EVERYDAY, ...facts })

const seats = (facts: Partial<Facts>): string => situated(facts).route.seats.join(' ')

/**
 * Whether a route runs down a link the plate never draws, or stops at a step
 * that does not end the fetch.
 */
const astray = (route: Route): boolean =>
  !route.links.every(key => PLAN.links.has(key)) || STEPS[route.stops.at(-1)!.step].kind !== 'end'

describe('the route an everyday rerun takes', () => {
  it('answers yes at every question but whether the run was started with --refresh', () => {
    expect(situated().route.stops.filter(stop => stop.yes !== undefined).map(stop => [stop.step, stop.yes]))
      .toStrictEqual([
        ['saved', true], ['refresh', false], ['small', true], ['accepted', true], ['differs', true],
        ['returned', true]
      ])
  })

  it('tallies each month and each day, then saves the readings of the days that differ', () => {
    expect(seats({})).toBe('look saved refresh small months accepted differs days readings returned save')
  })

  it('stands as an everyday rerun, whereas any answer taken the other way does not', () => {
    expect([situated().everyday, situated().flipped('small').everyday]).toStrictEqual([true, false])
  })
})

describe('the route each set of facts sends the fetch down', () => {
  it.each([
    { facts: { holds: false }, route: 'look saved columns-whole whole returned save' },
    { facts: { holds: false, empty: true }, route: 'look saved columns-whole whole returned earlier save' },
    { facts: { refresh: true }, route: 'look saved refresh columns-whole whole returned save' },
    {
      facts : { empty: true, refresh: true },
      route : 'look saved refresh columns-whole whole returned earlier keep'
    },
    { facts: { differs: false }, route: 'look saved refresh small months accepted differs keep' },
    {
      facts : { empty: true },
      route : 'look saved refresh small months accepted differs days readings returned earlier keep'
    },
    {
      facts : { due: true },
      route : 'look saved refresh small columns-join same-join join months accepted differs days '
            + 'readings returned save'
    },
    {
      facts : { changed: true, due: true },
      route : 'look saved refresh small columns-join same-join whole returned save'
    },
    {
      facts : { refused: true },
      route : 'look saved refresh small months accepted columns-refused same-refused fail'
    },
    {
      facts : { changed: true, refused: true },
      route : 'look saved refresh small months accepted columns-refused same-refused whole returned '
            + 'save'
    },
    {
      facts : { changed: true, empty: true, refused: true },
      route : 'look saved refresh small months accepted columns-refused same-refused whole returned '
            + 'earlier save'
    }
  ])('takes $route where $facts holds', ({ facts, route }) => {
    expect(seats(facts)).toBe(route)
  })

})

describe('the route every set of facts sends the fetch down', () => {
  it('runs down only the links the plate draws, from its first step to a step that ends the fetch', () => {
    expect(EVERY.map(facts => new Situation(facts).route).filter(astray)).toStrictEqual([])
  })

  it('counts --refresh only where the gauge holds files already', () => {
    expect(situated({ holds: false, refresh: true }).facts.refresh).toBe(false)
  })
})

describe('an answer a reader takes the other way', () => {
  it.each(['saved', 'refresh', 'small', 'same', 'accepted', 'differs', 'returned'] as const)(
    'answers %s the other way and nothing else', question => {
      const flipped = situated().flipped(question)
      expect(flipped.answers(question)).toBe(!situated().answers(question))
    })

  it('may be taken at every question but whether readings are saved from an earlier fetch', () => {
    expect(Object.keys(STEPS).filter(step => STEPS[step as keyof typeof STEPS].kind === 'ask')
      .filter(step => !askable(step as keyof typeof STEPS))).toStrictEqual(['earlier'])
  })
})

describe('the route an answer leads to from its question on', () => {
  it('runs on down the route taken where the answer is the one taken', () => {
    expect(situated().onward('differs', true).seats)
      .toStrictEqual(['differs', 'days', 'readings', 'returned', 'save'])
  })

  it('runs down the route the other answer would take', () => {
    expect(situated().onward('differs', false).seats).toStrictEqual(['differs', 'keep'])
  })

  it('stays on the route taken at a question no reader answers', () => {
    const empty = situated({ empty: true })
    expect(empty.onward('earlier', false).seats).toStrictEqual(['earlier', 'keep'])
  })

  it('is empty at a question the route never reaches', () => {
    expect(situated().onward('same-join', true).stops).toStrictEqual([])
  })
})
