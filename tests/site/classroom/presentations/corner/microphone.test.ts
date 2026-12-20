// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { Microphone } from '../../../../../docs/classroom/presentations/corner/microphone.ts'
import { test } from '../../../common/presentations/audio.ts'

/**
 * A microphone the viewer has allowed, read once a frame for each of `frames`.
 */
async function heard(frames = 1): Promise<Microphone> {
  const mic = new Microphone()
  await mic.start(new AudioContext())
  for (let frame = 0; frame < frames; frame++) mic.read()
  return mic
}

/**
 * The microphone's level, pitch, and brightness to two places.
 */
const readings = (mic: Microphone): number[] =>
  [mic.level, mic.pitch, mic.bright].map(value => Math.round(value * 100) / 100)

describe('the speaker’s microphone, opened', () => {
  test('holds the level at zero where the viewer refuses it, reading nothing', async () => {
    const mic = new Microphone()
    const refused = new DOMException('No', 'NotAllowedError')
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(refused)
    await mic.start(new AudioContext())
    mic.read()
    expect([mic.heard, readings(mic)]).toStrictEqual([false, [0, 0.5, 0.5]])
  })

  test('shares one request between presses while the viewer is answering', async ({ audio }) => {
    const mic = new Microphone()
    const ctx = new AudioContext()
    await Promise.all([mic.start(ctx), mic.start(ctx)])
    expect([
      vi.mocked(navigator.mediaDevices.getUserMedia).mock.calls.length,
      audio.nodes(ctx, 'MediaStreamAudioSourceNode').length,
      mic.heard
    ]).toStrictEqual([1, 1, true])
    mic.stop()
  })

  test('stops a stream allowed after the talk closes without connecting it', async ({ audio }) => {
    const mic = new Microphone()
    const ctx = new AudioContext()
    const opening = mic.start(ctx)
    mic.stop()
    await opening
    expect([
      audio.stream.tracks[0]!.stop.mock.calls.length,
      audio.nodes(ctx, 'MediaStreamAudioSourceNode').length,
      mic.heard
    ]).toStrictEqual([1, 0, false])
  })

  test('opens the stream once, and stops every track of it when closed', async ({ audio }) => {
    const mic = await heard(0)
    await mic.start(new AudioContext())
    mic.stop()
    expect([
      vi.mocked(navigator.mediaDevices.getUserMedia).mock.calls.length,
      mic.heard,
      mic.level,
      audio.stream.tracks[0]!.stop.mock.calls.length
    ]).toStrictEqual([1, false, 0, 1])
  })
})

describe('the speaker’s voice, read', () => {
  test.for([
    { amplitude: 0.001, level: 0 },
    { amplitude: 0.01, level: 0.15 },
    { amplitude: 0.1, level: 0.45 },
    { amplitude: 1, level: 0.6 }
  ])(
    'opens the level out over the span a voice at $amplitude of full scale reaches, at once on its attack',
    async ({ amplitude, level }, { audio }) => {
      audio.stream.level = amplitude
      expect(readings(await heard())[0]).toBe(level)
    }
  )

  test('falls away slowly once the voice goes quiet', async ({ audio }) => {
    audio.stream.level = 0.1
    const mic = await heard(2)
    audio.stream.level = 0.001
    mic.read()
    expect(readings(mic)[0]).toBe(0.52)
  })

  test('reads how high and how bright the voice sounds once it is loud enough to read', async ({ audio }) => {
    Object.assign(audio.stream, { level: 0.1, pitch: 240 })
    expect(readings(await heard())).toStrictEqual([0.45, 0.49, 0.06])
  })

  test('holds how high and how bright the voice sounds once it falls too quiet to read', async ({ audio }) => {
    Object.assign(audio.stream, { level: 0.1, pitch: 240 })
    const mic = await heard()
    audio.stream.level = 0.001
    for (let frame = 0; frame < 20; frame++) mic.read()
    audio.stream.pitch = 380
    mic.read()
    expect(readings(mic)).toStrictEqual([0.01, 0.49, 0.06])
  })
})
