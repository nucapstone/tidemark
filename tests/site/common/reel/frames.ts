import { groundOf, rasterSheet } from '../../../../docs/.vitepress/lib/shared/drawing/sheet.ts'
import { CYCLE }                 from '../../../../docs/.vitepress/lib/shared/reel/cycle.ts'
import { SHEET }                 from '../../../../docs/.vitepress/lib/shared/reel/reel.ts'
import { REELING }               from '../../../../docs/.vitepress/lib/shared/reel/schemas.ts'

/**
 * Every frame of one loop of the reel at its delay, built once for every suite
 * a worker runs.
 */
export const FRAMES = CYCLE(REELING.delay)

/**
 * The ground of the reel's scheme, which resvg lays beneath every frame.
 */
export const GROUND = groundOf(REELING.scheme)

/**
 * The rules resvg reads for the reel's first frame, in the reel's scheme and
 * with the reel's own utilities.
 */
export const sheetOf = (): Promise<string> => rasterSheet(FRAMES.slice(0, 1), REELING.scheme, [SHEET])
