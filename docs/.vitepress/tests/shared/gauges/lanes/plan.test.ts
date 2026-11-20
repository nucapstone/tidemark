import { describe, expect, it } from 'vitest'

import { PLAN, Plan }                         from '../../../../lib/shared/gauges/lanes/plan.ts'
import { LANES }                              from '../../../../lib/shared/gauges/lanes/schemas.ts'
import { EVERYDAY, Situation }                from '../../../../lib/shared/gauges/lanes/situation.ts'
import { NAMED, STEPS, type StepName, WHERE } from '../../../../lib/shared/gauges/lanes/steps.ts'

const EVERYDAY_ROUTE = new Situation().route

/**
 * The keys of the last `count` links or seats the plate draws.
 */
const keys = (drawn: readonly { key: string }[], count: number): string[] =>
  drawn.slice(-count).map(one => one.key)

describe('the plate the lanes are laid on', () => {
  it('seats every step the fetch can take at least once', () => {
    const seated = new Set([...PLAN.seats.values()].map(seat => seat.step))
    expect(seated).toStrictEqual(new Set(Object.keys(STEPS)))
  })

  it('links only seats it holds', () => {
    const ends = [...PLAN.links.values()].flatMap(link => [link.from.key, link.to.key])
    expect(ends.filter(key => !PLAN.seats.has(key))).toStrictEqual([])
  })

  it('sends every question down one link for each answer', () => {
    const asking = [...PLAN.seats.values()].filter(seat => seat.asks)
    expect(asking.map(seat => [PLAN.answered(seat.key, true).yes, PLAN.answered(seat.key, false).yes]))
      .toStrictEqual(asking.map(() => [true, false]))
  })

  it('stands tall enough for the last row and the foot beneath it', () => {
    const { first, foot, pitch } = LANES.rows
    expect(PLAN.height).toBe(first + 18 * pitch + foot)
  })

  it('lays its seats out as the record it is given sets them', () => {
    const wider = new Plan({ ...LANES, across: { disk: 100, erddap: 600, fetch: 350 } })
    expect(wider.seats.get('look')!.x).toBe(100)
  })
})

describe('the order the plate draws its links and seats in', () => {
  const { links, seats } = PLAN.order(EVERYDAY_ROUTE)

  it('draws the route after every branch it leaves out', () => {
    expect([keys(links, EVERYDAY_ROUTE.links.length), keys(seats, EVERYDAY_ROUTE.seats.length)])
      .toStrictEqual([EVERYDAY_ROUTE.links, EVERYDAY_ROUTE.seats])
  })

  it('draws every link and seat once', () => {
    expect([links.length, seats.length]).toStrictEqual([PLAN.links.size, PLAN.seats.size])
  })
})

describe('what a held mark lights', () => {
  const situation = new Situation()

  it('lights every seat in a lane whose head is held, and no link', () => {
    const lit = PLAN.lit({ lane: 'disk' }, situation)
    expect([lit.links.size, [...lit.seats].filter(seat => STEPS[PLAN.seats.get(seat)!.step].where !== 'disk')])
      .toStrictEqual([0, []])
  })

  it('lights a held box, each link touching it, and the seat at the far end of each', () => {
    expect(PLAN.lit({ seat: 'refresh' }, situation)).toStrictEqual({
      links : new Set(['saved>refresh', 'refresh>columns-whole', 'refresh>small']),
      seats : new Set(['refresh', 'saved', 'columns-whole', 'small'])
    })
  })

  it('lights the route an answer leads to from its question on', () => {
    expect(PLAN.lit({ seat: 'differs', yes: false }, situation)).toStrictEqual({
      links : new Set(['differs>keep']),
      seats : new Set(['differs', 'keep'])
    })
  })

  it('lights only the link an answer takes where the route never reaches its question', () => {
    expect(PLAN.lit({ seat: 'same-join', yes: false }, situation)).toStrictEqual({
      links : new Set(['same-join>whole']),
      seats : new Set(['same-join', 'whole'])
    })
  })
})

describe('the way round each box the route takes', () => {
  const rounds = PLAN.rounds(new Situation({ ...EVERYDAY, holds: false }).route)

  it.each([
    { into: [224, 144], seat: 'saved'         },
    { into: [448, 192], seat: 'columns-whole' }
  ])('enters $seat where the link into it ends', ({ into, seat }) => {
    expect(rounds.get(seat)).toMatch(new RegExp(`^M${into[0]} ${into[1]} `, 'u'))
  })

  it('starts the first box at the middle of its top edge and goes all the way round the last', () => {
    const save = rounds.get('save')!
    expect([rounds.get('look')!.startsWith('M112 66 '), save.slice(1, save.indexOf(' L'))])
      .toStrictEqual([true, save.split(' L').at(-1)])
  })

  it('rounds every seat of the route', () => {
    const route = new Situation({ ...EVERYDAY, holds: false }).route
    expect([...rounds.keys()]).toStrictEqual(route.seats)
  })
})

describe('a step seated more than once', () => {
  it.each(['columns', 'same'] satisfies StepName[])('stands %s at every place the route can reach it',
    step => {
      expect([...PLAN.seats.values()].filter(seat => seat.step === step).length).toBeGreaterThan(1)
    })
})

describe('a lane’s head', () => {
  it.each(WHERE)('centers the %s lane’s icon and name together on its middle, each to a tenth', where => {
    const { advance, gap, icon } = LANES.heads
    const { name, icon: drawn }  = PLAN.head(where)
    const middle                 = Number(name) - gap + (gap + NAMED[where].length * advance) / 2
    expect([Math.abs(middle) <= 0.05, Math.abs(Number(drawn) - Number(name) + gap - icon) < 0.11, /^-?\d+(\.\d)?$/u.test(name)])
      .toStrictEqual([true, true, true])
  })
})
