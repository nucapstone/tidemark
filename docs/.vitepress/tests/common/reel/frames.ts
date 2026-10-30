import type { Drawing } from '../../../lib/shared/drawing/paint.ts'
import { rasterSheet }  from '../../../lib/shared/drawing/sheet.ts'
import { SHEET }        from '../../../lib/shared/reel/reel.ts'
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

/**
 * The rules resvg reads for the first frame of the take `name`, in the reel's
 * scheme and with the reel's own utilities.
 */
export const sheetOf = (name: keyof typeof TAKES): Promise<string> =>
  rasterSheet(framesOf(name).slice(0, 1), REELING.scheme, [SHEET])
