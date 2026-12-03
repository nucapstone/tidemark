import { describe, expect, it } from 'vitest'

import { PLAN } from '../../../../../docs/.vitepress/lib/shared/gauges/lanes/plan.ts'

const ASK  = PLAN.seats.get('refresh')!
const LOOK = PLAN.seats.get('look')!

/**
 * The points a line written as a trail of `M` and `L` commands passes through.
 */
const pointsOf = (d: string): number[][] =>
  [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].map(([, x, y]) => [Number(x), Number(y)])

describe('a seat on the plate', () => {
  it.each([
    { half: 106, round: 22, seat: ASK,  x: 330, y: 200 },
    { half: 100, round: 8,  seat: LOOK, x: 112, y: 88  }
  ])('stands $seat.key at $x across and $y down, $half either side of it', ({ half, round, seat, x, y }) => {
    expect([seat.half, seat.round, seat.x, seat.y]).toStrictEqual([half, round, x, y])
  })

  it('stands a box twice its half height tall, from its top edge to its bottom one', () => {
    expect([LOOK.top, LOOK.bottom]).toStrictEqual([[112, 66], [112, 110]])
  })

  it.each([
    { expected: [212, 91], toward: 600 },
    { expected: [12, 91],  toward: 0   }
  ])('leaves by the side facing $toward', ({ expected, toward }) => {
    expect(LOOK.side(toward, 3)).toStrictEqual(expected)
  })

  it('draws its icon further in and larger on a box that acts than on a question', () => {
    expect([LOOK.icon, ASK.icon]).toStrictEqual(['translate(-83 0) scale(1.2)', 'translate(-92 0)'])
  })

  it.each([
    { seat: ASK,  words: [-80, 4.5] },
    { seat: LOOK, words: [-66, -4]  }
  ])('sets the first line of $seat.key where its lines stand centered', ({ seat, words }) => {
    expect(seat.words).toStrictEqual(words)
  })
})

describe('a question’s answers', () => {
  it('fill the cap at its right end, yes over no', () => {
    expect(ASK.caps.map(cap => [cap.word, cap.yes, cap.x, cap.y])).toStrictEqual([
      ['YES', true, 81, -7.2],
      ['NO', false, 81, 14.6]
    ])
  })

  it('each end on the box’s round end', () => {
    expect(ASK.caps.map(cap => cap.d)).toStrictEqual([
      'M62 -22H84A22 22 0 0 1 106 0H62Z',
      'M62 0H106A22 22 0 0 1 84 22H62Z'
    ])
  })

  it('stand apart from its words and from each other', () => {
    expect(ASK.parting).toBe('M62 -22V22M62 0H106')
  })
})

describe('the way round a box', () => {
  it('runs clockwise from where the route enters to where it leaves', () => {
    const points = pointsOf(LOOK.orbit([112, 66], [212, 88]))
    expect([points[0], points.at(-1), points[1]![0]! > 112]).toStrictEqual([[112, 66], [212, 88], true])
  })

  it('runs all the way round where the route enters and leaves at one place', () => {
    const points = pointsOf(LOOK.orbit([112, 66], [112, 66]))
    expect([points.length > 200, points.map(([, y]) => y)]).toStrictEqual([true, expect.arrayContaining([110])])
  })

  it('keeps to the box’s own outline', () => {
    const points = pointsOf(ASK.orbit(ASK.top, ASK.bottom)).slice(1, -1)
    const across = Math.max(...points.map(([x]) => Math.abs(x! - 330)))
    const down   = Math.max(...points.map(([, y]) => Math.abs(y! - 200)))
    expect([across, down]).toStrictEqual([106, 22])
  })
})
