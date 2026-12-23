/**
 * The ways a part of a slide comes in on its beat.
 */

/**
 * How a part comes in on its beat: fading, rising, growing, drawing along its
 * length, or sliding out from beneath the slide's first card.
 */
export type Arrival = keyof typeof ARRIVALS

/**
 * The class each way of coming in on a beat takes, written out whole so the
 * sheet builds each one.
 */
export const ARRIVALS = {
  draw: 'tk-bt-draw',
  fade: 'tk-bt-fade',
  grow: 'tk-bt-grow',
  rise: 'tk-bt-rise',
  unstack: 'tk-bt-unstack'
} as const
