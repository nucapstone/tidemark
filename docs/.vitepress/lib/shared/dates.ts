/**
 * One day a month's grid sets out, where `from` and `to` mark where the band
 * of the fetch's span starts and stops on that day's row.
 */
export interface Cell {
  day  : string
  from : boolean
  in   : boolean
  to   : boolean
}

/**
 * One month of a year, counted from zero as `Date` counts it.
 */
export interface Month {
  month : number
  year  : number
}

/**
 * A day in milliseconds, which every calendar on the site counts in.
 */
export const DAY = 86_400_000
const MOVES      = { ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7 } as const
const NARROW     = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'narrow' })
/**
 * The first Sunday after the epoch, 1970-01-04, three days on from the
 * Thursday the epoch fell on.
 */
const SUNDAY = 3 * DAY
/**
 * The initial of each day of the week from Sunday, as a calendar heads its
 * columns.
 */
export const WEEKDAYS = Array.from({ length: 7 }, (_, day) => NARROW.format(SUNDAY + day * DAY))

/**
 * The ISO day `offset` days on from `day`.
 */
const plus = (day: string, offset: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + offset * DAY).toISOString().slice(0, 10)

/**
 * Every day of a month laid out on a grid of six weeks from Sunday, with an
 * empty cell before the first and after the last, each day marked where it
 * falls inside the span.
 *
 * Args:
 *   month : The month to lay out.
 *   span  : The first and the last day of the span, or fewer days where the
 *     span is not set.
 */
export function cells(month: Month, span: readonly string[]): (Cell | null)[] {
  const lead  = new Date(Date.UTC(month.year, month.month, 1)).getUTCDay()
  const count = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate()
  const [start, end] = span.length === 2 ? span.toSorted() : []
  const laid  = Array.from({ length: count }, (_, index): Cell => {
    const day    = dayIn(month, index + 1)
    const within = start !== undefined && end !== undefined && day >= start && day <= end
    const column = (lead + index) % 7
    return {
      day,
      from : within && (day === start || column === 0 || index === 0),
      in   : within,
      to   : within && (day === end || column === 6 || index === count - 1)
    }
  })
  return [
    ...Array.from({ length: lead }, () => null),
    ...laid,
    ...Array.from({ length: 42 - lead - count }, () => null)
  ]
}

/**
 * Writes one day of a month as its ISO date.
 */
export const dayIn = (month: Month, date: number): string =>
  `${month.year}-${String(month.month + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`

/**
 * Whether one of `months` holds `day`.
 */
export const holds = (months: readonly Month[], day: string): boolean =>
  months.some(month => day.startsWith(dayIn(month, 1).slice(0, 8)))

/**
 * Writes a day the way the sentence reads it, such as `Jan 19, 2023`.
 */
export const said = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    day      : 'numeric',
    month    : 'short',
    timeZone : 'UTC',
    year     : 'numeric'
  })

/**
 * The month `by` months on from `month`, or back where `by` is negative.
 */
export function shifted(month: Month, by: number): Month {
  const counted = month.year * 12 + month.month + by
  return { month: ((counted % 12) + 12) % 12, year: Math.floor(counted / 12) }
}

/**
 * The months a calendar shows around `day`, `count` of them side by side, with
 * `day`'s own month last where `late` holds, so a span's last day sits on the
 * span's inside, and first otherwise.
 */
export function shown(day: string, count: number, late: boolean): Month[] {
  const home = { month: Number(day.slice(5, 7)) - 1, year: Number(day.slice(0, 4)) }
  return Array.from({ length: count }, (_, index) => shifted(home, late ? index - count + 1 : index))
}

/**
 * The day an arrow key moves to from `day`, a day to either side or a week up
 * or down, or nothing for any other key.
 */
export const moved = (day: string, key: string): string | null =>
  key in MOVES ? plus(day, MOVES[key as keyof typeof MOVES]) : null

/**
 * Writes a month as its title reads, such as `August 2026`.
 */
export const titled = (month: Month): string =>
  new Date(Date.UTC(month.year, month.month, 1)).toLocaleDateString('en-US', {
    month    : 'long',
    timeZone : 'UTC',
    year     : 'numeric'
  })
