import { rasterSheet } from '../../../lib/shared/drawing/sheet.ts'
import { CYCLE }       from '../../../lib/shared/reel/cycle.ts'
import { SHEET }       from '../../../lib/shared/reel/reel.ts'
import { REELING }     from '../../../lib/shared/reel/schemas.ts'

/**
 * Every frame of one loop of the reel at its delay, built once for every suite
 * a worker runs.
 */
export const FRAMES = CYCLE(REELING.delay)

/**
 * The rules resvg reads for the reel's first frame, in the reel's scheme and
 * with the reel's own utilities.
 */
export const sheetOf = (): Promise<string> => rasterSheet(FRAMES.slice(0, 1), REELING.scheme, [SHEET])
