import { describe, expect, it } from 'vitest'

import * as dates from '../../lib/shared/dates.ts'

const AUGUST = { month: 7, year: 2026 }

/**
 * A banded day as its date, with `<` where the band starts on it and `>` where
 * the band stops.
 */
const banded = (cell: dates.Cell): string =>
  `${cell.day.slice(8)}${cell.from ? '<' : ''}${cell.to ? '>' : ''}`

describe('a month on the grid', () => {
  const cells = dates.cells(AUGUST, ['2026-08-05', '2026-08-12'])

  it('fills six weeks from Sunday, with empty cells before the first and after the last', () => {
    expect(cells).toHaveLength(42)
    expect(cells.findIndex(Boolean)).toBe(6)
    expect(cells.filter(Boolean)).toHaveLength(31)
  })

  it('marks where the band of the span starts and stops on each row it crosses', () => {
    expect(cells.filter(cell => cell?.in).map(cell => banded(cell!)))
      .toStrictEqual(['05<', '06', '07', '08>', '09<', '10', '11', '12>'])
  })

  it('sets no band where the span is not whole', () => {
    expect(dates.cells(AUGUST, ['2026-08-05']).some(cell => cell?.in)).toBe(false)
  })
})

describe('the months in view', () => {
  it.each([
    { count: 2, late: true, shown: ['2026-07', '2026-08'] },
    { count: 2, late: false, shown: ['2026-08', '2026-09'] },
    { count: 1, late: true, shown: ['2026-08'] }
  ])('set $count months with the day’s own last where late is $late', ({ count, late, shown }) => {
    expect(dates.shown('2026-08-31', count, late).map(month => dates.dayIn(month, 1).slice(0, 7)))
      .toStrictEqual(shown)
  })

  it('turn over across a year in either direction', () => {
    expect(dates.shifted({ month: 0, year: 2026 }, -1)).toStrictEqual({ month: 11, year: 2025 })
    expect(dates.shifted({ month: 11, year: 2025 }, 13)).toStrictEqual({ month: 0, year: 2027 })
  })

  it('hold a day only where one of them is its month', () => {
    expect(dates.holds([AUGUST], '2026-08-31')).toBe(true)
    expect(dates.holds([AUGUST], '2026-09-01')).toBe(false)
  })
})

describe('the words and the keys', () => {
  it('write a day as the sentence reads it and a month as its title reads', () => {
    expect(dates.said('2023-01-19')).toBe('Jan 19, 2023')
    expect(dates.titled(AUGUST)).toBe('August 2026')
  })

  it.each([
    { day: '2026-08-31', key: 'ArrowRight', to: '2026-09-01' },
    { day: '2026-08-01', key: 'ArrowLeft', to: '2026-07-31' },
    { day: '2026-08-03', key: 'ArrowUp', to: '2026-07-27' },
    { day: '2026-08-28', key: 'ArrowDown', to: '2026-09-04' },
    { day: '2026-08-28', key: 'Enter', to: null }
  ])('move from $day on $key to $to', ({ day, key, to }) => {
    expect(dates.moved(day, key)).toBe(to)
  })
})

describe('the weekdays', () => {
  it('head the columns with each weekday’s initial from Sunday', () => {
    expect(dates.WEEKDAYS).toStrictEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
  })
})
