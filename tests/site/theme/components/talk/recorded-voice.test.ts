import { describe, expect, it } from 'vitest'

import { PER_SECOND, loudness } from '../../../../../docs/.vitepress/theme/components/talk/recorded-voice.ts'
import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import levels from '../../../../../docs/.vitepress/lib/shared/talk/recording/levels.json' with { type: 'json' }

describe('the recording’s loudness', () => {
  it('was measured from the recording the page plays', () => {
    expect(levels.sha256).toBe(RECORDING.sha256)
  })

  it('holds a reading for each step of the recording, as a share of full scale', async () => {
    const read = await loudness()
    // The decoder pads the last step, so the count may run one past the duration.
    expect(Math.abs(read.length - Math.ceil(RECORDING.duration * PER_SECOND))).toBeLessThanOrEqual(1)
    expect(Math.max(...read)).toBeGreaterThan(0)
    expect(Math.max(...read)).toBeLessThanOrEqual(1)
  })
})
