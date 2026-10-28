import type { EntryKey } from '@tidemark/kit/pieces'

import { CHROME }      from './chrome.ts'
import { CONTROLS }    from './controls.ts'
import { DRAWING }     from './drawing.ts'
import { MOTION }      from './motion.ts'
import type { Scened } from './parts.ts'

/**
 * What each entry of the kit sets out, its scene and its examples, under the
 * entry's key.
 */
export const SCENED: Readonly<Record<EntryKey, Scened>> = { chrome: CHROME, controls: CONTROLS, drawing: DRAWING, motion: MOTION }
