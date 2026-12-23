import shipped from './recording.json' with { type: 'json' }

import type { Recording } from './recording.ts'

/**
 * The recording the site plays, as its inputs state it.
 */
export const RECORDING: Recording = shipped
