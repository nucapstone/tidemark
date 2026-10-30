import { COVERAGE }  from './coverage.ts'
import * as cycle    from './cycle.ts'
import type { Take } from './frames.ts'
import { TIDE_SUM }  from './sum.ts'

type TakeName = keyof typeof TAKES

/**
 * Every take a reel plays, under the name `mise reel` takes it by.
 */
export const TAKES = {
  coverage : COVERAGE,
  fan      : cycle.FAN,
  grid     : cycle.GRID,
  hatch    : cycle.HATCH,
  rings    : cycle.RINGS,
  sweep    : cycle.SWEEP,
  tide     : TIDE_SUM
} as const satisfies Readonly<Record<string, Take>>
/**
 * The take the README opens on.
 */
export const README: TakeName = 'fan'

/**
 * Finds the take `name` names, the README's own where it names none.
 *
 * Raises:
 *   Error: Where `name` names no take, listing every name a take goes under.
 */
export function named(name: string = README): Take {
  if (Object.hasOwn(TAKES, name)) return TAKES[name as TakeName]
  throw new Error(`no take is named ${name}, only ${Object.keys(TAKES).join(', ')}`)
}
