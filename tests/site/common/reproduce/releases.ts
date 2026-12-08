import type { Replayable } from '../../../../docs/.vitepress/lib/shared/sandbox/schemas.ts'

/**
 * The releases a replay rebuilds, newest first, across two series.
 */
export const REPLAYABLE: readonly Replayable[] = [
  { bytes: 5.4e9,  published: '2026-11-21T22:10:00Z', tag: '1.4.0' },
  { bytes: 5.28e9, published: '2026-11-07T20:38:35Z', tag: '1.2.0' },
  { bytes: 3.67e9, published: '2026-10-24T05:40:41Z', tag: '1.0.0' },
  { bytes: 2.9e9,  published: '2026-10-15T21:26:57Z', tag: '0.4.0' }
]
