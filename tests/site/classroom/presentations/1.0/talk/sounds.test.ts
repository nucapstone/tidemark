import { describe, expect, vi } from 'vitest'

import { SOUNDS } from '../../../../../../docs/classroom/presentations/1.0/talk/sounds.ts'
import { test }   from '../../../../common/presentations/audio.ts'

/**
 * Every voice the talk plays, by name.
 */
const VOICES = Object.entries({ ...SOUNDS.cues, ...SOUNDS.transitions })
  .map(([name, voice]) => ({ name, voice }))

describe('the talk’s sounds', () => {
  test.for(VOICES)('play $name from the moment it is played, each note at most a tenth of full scale', (
    { voice },
    { audio }
  ) => {
    const ctx     = new AudioContext()
    voice(ctx, 2, new GainNode(ctx))
    const tones   = audio.nodes<OscillatorNode>(ctx, 'OscillatorNode')
    const starts  = tones.map(tone => vi.mocked(tone.start).mock.calls[0]![0]!)
    const stops   = tones.map(tone => vi.mocked(tone.stop).mock.calls[0]![0]!)
    const levels  = audio.nodes<GainNode>(ctx, 'GainNode').slice(1).flatMap(({ gain }) =>
      [gain.setValueAtTime, gain.linearRampToValueAtTime, gain.exponentialRampToValueAtTime]
        .flatMap(set => vi.mocked(set).mock.calls.map(([value]) => value)))
    const loudest = Math.max(...levels)
    expect([
      tones.length > 0, Math.min(...starts) >= 1.99, Math.max(...stops) < 8, loudest > 0, loudest <= 0.1
    ]).toStrictEqual([true, true, true, true, true])
  })

  test('carry the loudness each voice was measured at', () => {
    expect(Object.keys(SOUNDS.loudest).toSorted()).toStrictEqual(VOICES.map(({ name }) => name).toSorted())
  })
})
