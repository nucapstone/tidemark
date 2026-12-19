import { describe, expect, it, vi } from 'vitest'

import * as sound from '../../../../../docs/classroom/presentations/sound/sound.ts'
import { test }   from '../../../common/presentations/audio.ts'

describe('the page’s sound', () => {
  it('plays nothing where the page can make no sound', async () => {
    await sound.close()
    vi.stubGlobal('AudioContext', null)
    const voice = vi.fn<sound.Voice>()
    sound.join({ cues: {}, loudest: {}, transitions: { lone: voice } })
    expect([sound.play('lone'), voice.mock.calls]).toStrictEqual([null, []])
  })

  test('plays nothing for a voice no talk has joined', async () => {
    expect(sound.play('unheard')).toBeNull()
    await sound.close()
  })

  test('plays a voice a moment from now through a gain at its level into the page’s one compressor', async ({
    audio
  }) => {
    const voice = vi.fn<sound.Voice>()
    sound.join({ cues: { cue: voice }, loudest: { cue: -20, edge: -30 }, transitions: { edge: voice } })
    const ctx                  = sound.play('cue')!
    sound.play('edge')
    const gains                = audio.nodes<GainNode>(ctx, 'GainNode')
    const [squeeze, ...others] = audio.nodes<DynamicsCompressorNode>(ctx, 'DynamicsCompressorNode')
    const calls                = voice.mock.calls
    const levels               = gains.map(gain => gain.gain.value)
    await sound.close()
    expect([levels, squeeze!.threshold.value, others.length, calls]).toStrictEqual([
      [10 ** (-4 / 20), 10 ** (4 / 20)], -14, 0, [[ctx, 0.03, gains[0]], [ctx, 0.03, gains[1]]]
    ])
  })

  test('wakes its context inside a press, and once closed opens another on the next', async ({ audio }) => {
    const first  = sound.ready()!
    const state  = first.state
    await sound.close()
    const second = sound.ready()!
    await sound.close()
    expect([state, audio.contexts.length, first === second, first.state]).toStrictEqual([
      'running', 2, false, 'closed'
    ])
  })
})

describe('an interrupted transition', () => {
  test('cuts off only the interrupted transition, including notes still to play', async ({ audio }) => {
    const stop  = new AbortController()
    const voice = vi.fn<sound.Voice>()
    sound.join({ cues: {}, loudest: {}, transitions: { gap: voice } })
    const ctx   = sound.play('gap', stop.signal)!
    sound.play('gap')
    const [first, second] = audio.nodes<GainNode>(ctx, 'GainNode')
    const cut             = vi.spyOn(first!, 'disconnect')
    const other           = vi.spyOn(second!, 'disconnect')
    stop.abort()
    expect(sound.play('gap', stop.signal)).toBeNull()
    expect([cut.mock.calls.length, other.mock.calls.length, voice.mock.calls.length]).toStrictEqual([1, 0, 2])
    await sound.close()
  })
})
