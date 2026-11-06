/**
 * The rules of `Pace` in `src/tidemark/services/pacing.py`, written out for the
 * throttle: a refusal halves how many requests the host takes at once and closes
 * it for a wait drawn between none and a window that doubles with each refusal
 * since the host last answered, and an answer adds the reciprocal of what the
 * host takes at once.
 */
const WINDOW = { ceiling: 120, start: 1 } as const

/**
 * The toy's own sizes, which no source gives, since the CO-OPS documentation
 * names no rate: how long a request takes to answer in seconds, how many
 * requests the toy fetch has to send at once, and how long a run is drawn.
 */
export const TOY = { answer: 4, opening: 16, span: 120 } as const

/**
 * The window after `strikes` refusals since the host last answered, as
 * tenacity's `wait_full_jitter` reads the attempt number.
 */
export const windowAfter = (strikes: number): number =>
  Math.min(WINDOW.start * 2 ** (strikes - 1), WINDOW.ceiling)

/**
 * The share of the window the wait draws at the `count`th refusal, which runs
 * through a fixed sequence so a run reads the same each time it is drawn, where
 * the package draws it at random.
 */
const drawn = (count: number): number => (0.62 + count * 0.61803) % 1 * 0.9 + 0.05

/**
 * The counts `Pace` keeps, one method for each thing that happens to a host.
 */
export class Pace {
  closed             = 0
  count              = 0
  held               = 0
  places: number | null = null
  strikes            = 0

  /** How many requests the host takes at once, the toy's whole fetch until its first refusal. */
  get taking(): number {
    return this.places ?? TOY.opening
  }

  /** Whether the host already has as many in flight as it takes at once. */
  get full(): boolean {
    return this.places !== null && this.held >= Math.floor(this.places)
  }

  /** One request lands answered. */
  answer(): void {
    this.held   -= 1
    this.strikes = 0
    if (this.places !== null) this.places += 1 / this.places
  }

  /** One request lands refused at `now`, as `Pace.narrowed` reads it. */
  refuse(now: number): void {
    this.strikes += 1
    this.places  = Math.max(Math.min(this.held, this.places ?? this.held) / 2, 1)
    const window = windowAfter(this.strikes)
    const wait   = drawn(this.count) * window
    this.count  += 1
    this.closed  = Math.max(this.closed, now + wait)
    this.held   -= 1
  }
}

/**
 * A number of seconds as a reader reads it.
 */
export const seconds = (value: number): string =>
  `${value.toFixed(value >= 10 ? 0 : 1)} s`

/**
 * What the host takes at once, floored as `Pace.full` floors it.
 */
export const whole = (places: number): number => Math.floor(places)
