import * as mock                from 'standardized-audio-context-mock'
import { describe, expect, vi } from 'vitest'

import * as voices from '../../../../../docs/classroom/presentations/sound/voices.ts'
import { test }    from '../../../common/presentations/audio.ts'

/**
 * Each value `param` stands at on `ctx`'s clock at every one of `times`, to
 * four places, the clock moved on to each in turn.
 */
const along = (ctx: BaseAudioContext, param: AudioParam, times: readonly number[]): Promise<number[]> =>
  times.reduce(async (read, time) => {
    const values = await read
    await mock.registrar.getDeLorean(ctx as never)!.travel(time - ctx.currentTime)
    return [...values, fourPlaces(param.value)]
  }, Promise.resolve([] as number[]))

/**
 * `value` to four places, as the suite reads every time and level.
 */
const fourPlaces = (value: number): number => Math.round(value * 1e4) / 1e4

/**
 * When each of `nodes` starts and stops on its context's clock, to four
 * places.
 */
const played = (nodes: readonly OscillatorNode[]): number[][] => nodes.map(node =>
  [node.start, node.stop].map(call => fourPlaces(vi.mocked(call).mock.calls[0]![0]!)))

describe('a hum', () => {
  test('rises to its level, holds it, and dies away, its pitch bent on the way', async ({ audio }) => {
    const ctx    = new AudioContext()
    const out    = new GainNode(ctx)
    const node   = voices.hum(ctx, 1, out, 220, 0.04, 2, { bend: [[0.5, 440]], hold: 0.8, rise: 0.2 })
    const gain   = audio.nodes<GainNode>(ctx, 'GainNode').find(made => made !== out)!
    const levels = await along(ctx, gain.gain, [1, 1.1, 1.2, 1.8, 3])
    const pitch  = await along(ctx, node.frequency, [1, 1.25, 1.5])
    expect([levels, pitch, played([node])]).toStrictEqual([
      [0, 0.02, 0.04, 0.04, 0.0001], [220, 311.127, 440], [[1, 3.05]]
    ])
  })

  test('holds a steady pitch, rising and holding for the same short while where no shape is given', async ({
    audio
  }) => {
    const ctx    = new AudioContext()
    const node   = voices.hum(ctx, 0, new GainNode(ctx), 330, 0.02, 1)
    const [gain] = audio.nodes<GainNode>(ctx, 'GainNode').slice(1)
    const dying  = fourPlaces(0.02 * (0.0001 / 0.02) ** ((0.5 - 0.03) / 0.97))
    const levels = await along(ctx, gain!.gain, [0.03, 0.5])
    expect([levels, node.frequency.value]).toStrictEqual([[0.02, dying], 330])
  })
})

describe('the other instruments', () => {
  test.for([
    { glide: 880, pitches: [440, 622.254, 880], type: 'triangle' as const, wave: 'triangle' },
    { glide: undefined, pitches: [440, 440, 440], type: undefined, wave: 'sine' }
  ])('sound a note shaped by its envelope, its pitch gliding to $glide', async ({ glide, pitches, type, wave }, {
    audio
  }) => {
    const ctx    = new AudioContext()
    voices.note(ctx, 0, new GainNode(ctx), 440, 1, 0.05, type, glide)
    const [node] = audio.nodes<OscillatorNode>(ctx, 'OscillatorNode')
    expect([await along(ctx, node!.frequency, [0, 0.4, 0.8]), node!.type, played([node!])]).toStrictEqual([
      pitches, wave, [[0, 1.05]]
    ])
  })

  test('mark a Morse beat a tenth of a second past its length at the beacon’s pitch unless given another', ({
    audio
  }) => {
    const ctx = new AudioContext()
    voices.blip(ctx, 2, new GainNode(ctx), 0.09, 0.04)
    voices.blip(ctx, 3, new GainNode(ctx), 0.27, 0.04, 440)
    const nodes = audio.nodes<OscillatorNode>(ctx, 'OscillatorNode')
    expect([nodes.map(node => node.frequency.value), played(nodes)]).toStrictEqual([
      [880, 440], [[2, 2.24], [3, 3.42]]
    ])
  })

  test('strike a wooden bar as a sine and a quieter one two octaves up dying four times as fast', ({ audio }) => {
    const ctx = new AudioContext()
    voices.mallet(ctx, 1, new GainNode(ctx), 220, 0.03)
    const nodes = audio.nodes<OscillatorNode>(ctx, 'OscillatorNode')
    expect([nodes.map(node => node.frequency.value), played(nodes)]).toStrictEqual([
      [220, 880], [[1, 1.85], [1, 1.25]]
    ])
  })
})

describe('a carried parameter', () => {
  test('runs through its values an equal ratio apart along its curve', () => {
    const ctx    = new AudioContext()
    const param  = new GainNode(ctx).gain
    const curved = vi.spyOn(param, 'setValueCurveAtTime')
    voices.carry(param, 2, 0.5, [100, 400, 200], share => share)
    const [values, at, length] = curved.mock.calls[0]!
    const steps                = Array.from(values as Float32Array)
    expect([
      steps.length, steps[0], Math.round(steps[63]!), Math.round(steps[127]!), at, length
    ]).toStrictEqual([128, 100, Math.round(100 * 4 ** (126 / 127)), 200, 2, 0.5])
  })
})
