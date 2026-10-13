import { describe, expect, it } from 'vitest'

import { Route, joined, toneOf } from '../../../../lib/shared/gauges/lanes/route.ts'

const ROUTE = new Route([
  { seat: 'look', step: 'look' },
  { seat: 'saved', step: 'saved', yes: false },
  { seat: 'columns-whole', step: 'columns' },
  { seat: 'whole', step: 'whole' }
])

describe('a route', () => {
  it('runs through its seats in order, down a link between each two', () => {
    expect([ROUTE.seats, ROUTE.links]).toStrictEqual([
      ['look', 'saved', 'columns-whole', 'whole'],
      ['look>saved', 'saved>columns-whole', 'columns-whole>whole']
    ])
  })

  it.each([
    { answer: false,     seat: 'saved' },
    { answer: undefined, seat: 'look'  },
    { answer: undefined, seat: 'keep'  }
  ])('reads $answer as the answer at $seat', ({ answer, seat }) => {
    expect(ROUTE.answer(seat)).toBe(answer)
  })

  it.each([
    { seat: 'look',          tone: 'plain' },
    { seat: 'columns-whole', tone: 'no'    },
    { seat: 'whole',         tone: 'plain' },
    { seat: 'keep',          tone: 'off'   }
  ])('tones $seat $tone, from the answer that led into it', ({ seat, tone }) => {
    expect(ROUTE.tone(seat)).toBe(tone)
  })

  it('runs on from a seat it takes, and nowhere from one it never reaches', () => {
    expect([ROUTE.from('columns-whole').seats, ROUTE.from('keep').seats])
      .toStrictEqual([['columns-whole', 'whole'], []])
  })
})

describe('a link', () => {
  it('is keyed by the seat it leaves and the seat it enters', () => {
    expect(joined('saved', 'refresh')).toBe('saved>refresh')
  })

  it.each([
    { tone: 'yes',   yes: true      },
    { tone: 'no',    yes: false     },
    { tone: 'plain', yes: undefined }
  ])('takes the tone $tone from the answer $yes', ({ tone, yes }) => {
    expect(toneOf(yes)).toBe(tone)
  })
})
