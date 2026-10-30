import type { Drawing } from '../../../lib/shared/drawing/paint.ts'
import { REELING }      from '../../../lib/shared/reel/schemas.ts'
import { TAKES }        from '../../../lib/shared/reel/takes.ts'

const BUILT = new Map<keyof typeof TAKES, Drawing[]>()

/**
 * Every frame of one loop of the take `name` at the reel's delay, built once
 * for every suite a worker runs.
 */
export function framesOf(name: keyof typeof TAKES): Drawing[] {
  if (!BUILT.has(name)) BUILT.set(name, TAKES[name].frames(REELING.delay))
  return BUILT.get(name)!
}
