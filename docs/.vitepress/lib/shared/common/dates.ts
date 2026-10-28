/**
 * A day in milliseconds, which every calendar on the site counts in.
 */
export const DAY    = 86_400_000
const NARROW        = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'narrow' })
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
