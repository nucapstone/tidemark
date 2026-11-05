import type { EntryKey } from '@tidemark/kit/pieces'

import { CHROME }      from './chrome.tsx'
import { CONTROLS }    from './controls.tsx'
import { DRAWING }     from './drawing.tsx'
import { MOTION }      from './motion.tsx'
import type { Scened } from './parts.tsx'

/**
 * What each entry of the kit sets out, its scene and its examples, under the
 * entry's key.
 */
export const SCENED: Readonly<Record<EntryKey, Scened>> = { chrome: CHROME, controls: CONTROLS, drawing: DRAWING, motion: MOTION }
