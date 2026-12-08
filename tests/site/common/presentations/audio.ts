import * as mock                            from 'standardized-audio-context-mock'
import { onTestFinished, test as base, vi } from 'vitest'

import type { Voice } from '../../../../docs/classroom/presentations/corner/rings.ts'
import * as sound     from '../../../../docs/classroom/presentations/sound/sound.ts'

/**
 * The page's sound on the Web Audio stand-in: each context it opens, the
 * nodes of one context by the kind of node, the stream the microphone the
 * viewer allows hands the page, and how many tones the page has sounded on
 * every context it opened.
 */
interface Audio {
  contexts : mock.AudioContext[]
  nodes    : <Kind>(ctx: object, kind: string) => Kind[]
  stream   : Stream
  tones    : () => number
}

/**
 * The options `hearing` takes: what closes the page's sound once the test
 * ends, and the talk's sounds the page plays from.
 */
interface Hearing {
  finished? : typeof onTestFinished
  sounds?   : sound.Sounds
}

/**
 * The options of a gain, an oscillator, a compressor, and an analyser the
 * page builds that the suite reads back.
 */
interface Options {
  fftSize?   : number
  frequency? : number
  gain?      : number
  threshold? : number
  type?      : OscillatorType
}

/**
 * A microphone's stream whose level a test sets: how loud the voice is, as
 * the amplitude its samples stand at, the pitch of its strongest harmonic in
 * Hz, and each track a page stops when it closes the microphone.
 */
interface Stream {
  getTracks : () => { stop: () => void }[]
  level     : number
  pitch     : number
  tracks    : { stop: ReturnType<typeof vi.fn<() => void>> }[]
}

/**
 * An analyser on the stand-in, whose own analyser reads nothing: each frame
 * of samples stands at the level of the stream whose source feeds the
 * context it was opened on, and its spectrum holds that stream's pitch alone.
 */
class Analyser extends mock.AudioNode<mock.AudioContext> {
  readonly fftSize           : number
  readonly frequencyBinCount : number

  constructor(context: mock.AudioContext, { fftSize = 2048 }: Options = {}) {
    super({
      channelCount          : 2,
      channelCountMode      : 'max',
      channelInterpretation : 'speakers',
      context               : context,
      numberOfInputs        : 1,
      numberOfOutputs       : 1
    })
    this.fftSize           = fftSize
    this.frequencyBinCount = fftSize / 2
  }

  /**
   * The stream the context's source reads.
   */
  get stream(): Stream {
    const [source] = mock.registrar.getAudioNodes(this.context, 'MediaStreamAudioSourceNode')
    return (source as unknown as { mediaStream: Stream }).mediaStream
  }

  getFloatFrequencyData(spectrum: Float32Array): void {
    spectrum.fill(-120)
    spectrum[Math.round(this.stream.pitch / (this.context.sampleRate / this.fftSize))] = -20
  }

  getFloatTimeDomainData(samples: Float32Array): void {
    samples.fill(this.stream.level)
  }
}

/**
 * A node of the stand-in built as a page builds it, with the options the
 * stand-in's own node leaves out set on it by `set`, called with `new` as the
 * browser's own constructor is.
 */
const optioned = <Made extends object>(
  Node : new (context: mock.AudioContext) => Made,
  set  : (made: Made, options: Options) => void
) => function built(context: mock.AudioContext, options: Options = {}): Made {
  const made = new Node(context)
  set(made, options)
  return made
}

/**
 * A stream at silence, its pitch an A below middle C.
 */
function silent(): Stream {
  const tracks = [{ stop: vi.fn<() => void>() }]
  return { getTracks: () => tracks, level: 0, pitch: 220, tracks }
}

/**
 * Runs the page's sound on the Web Audio stand-in that
 * `standardized-audio-context-mock` builds until the test ends, every node
 * kept by kind and every method on a node a spy, with the talk's `sounds`
 * joined where given, and grants the page the microphone as a viewer
 * allowing it would, closing the page's sound through `finished` once the
 * test ends.
 */
export function hearing({ finished = onTestFinished, sounds }: Hearing = {}): Audio {
  const contexts: mock.AudioContext[] = []
  const stream                        = silent()
  mock.setMockingImplementation(made => vi.fn<typeof made>(made))
  vi.stubGlobal('AnalyserNode', Analyser)
  vi.stubGlobal('AudioContext', function opened(options?: AudioContextOptions) {
    const ctx = new mock.AudioContext(options)
    contexts.push(ctx)
    return ctx
  })
  vi.stubGlobal(
    'DynamicsCompressorNode',
    optioned(mock.DynamicsCompressorNode, (made, { threshold = -24 }) => { made.threshold.value = threshold })
  )
  vi.stubGlobal('GainNode', optioned(mock.GainNode, (made, { gain = 1 }) => { made.gain.value = gain }))
  vi.stubGlobal(
    'OscillatorNode',
    optioned(mock.OscillatorNode, (made, { frequency = 440, type = 'sine' }) => {
      made.frequency.value = frequency
      made.type            = type
    })
  )
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable : true,
    value        : { getUserMedia: vi.fn<() => Promise<Stream>>(() => Promise.resolve(stream)) }
  })
  finished(async () => {
    mock.resetMockingImplementation()
    Reflect.deleteProperty(navigator, 'mediaDevices')
    await sound.close()
  })
  if (sounds) sound.join(sounds)
  return {
    contexts : contexts,
    nodes    : (ctx, kind) => mock.registrar.getAudioNodes(ctx as never, kind as never) as never,
    stream   : stream,
    tones    : () => contexts.flatMap(ctx => mock.registrar.getAudioNodes(ctx, 'OscillatorNode')).length
  }
}

/**
 * How many tones `voice` sounds, played once on a Web Audio stand-in context
 * of its own.
 */
export function tonesOf(voice: sound.Voice): number {
  const ctx = new mock.AudioContext()
  voice(ctx as never, 0, new mock.GainNode(ctx) as never)
  return mock.registrar.getAudioNodes(ctx, 'OscillatorNode').length
}

/**
 * A voice whose level a test sets frame by frame, read once a frame.
 */
export const voiced = (level = 0): Voice & { level: number } => ({
  bright : 0.5,
  level  : level,
  pitch  : 0.5,
  read   : vi.fn<() => void>()
})

/**
 * A test whose page's sound runs on the Web Audio stand-in, as `hearing` sets
 * it out, for every test that runs on it.
 */
export const test = base.extend<{ audio: Audio }>({
  audio: [async ({ onTestFinished: finished }, use) => { await use(hearing({ finished })) }, { auto: true }]
})
