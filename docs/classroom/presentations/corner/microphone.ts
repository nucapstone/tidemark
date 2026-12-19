/**
 * The speaker's voice through the viewer's microphone, which the corner's rings
 * follow once the viewer allows it: how loud it is, how high it sits, and how
 * bright it sounds, each from zero to one and read from one analyser into
 * arrays made once, so reading a frame allocates nothing.
 */
import { clamp }        from '@tidemark/kit/drawing'
import { useUserMedia } from '@vueuse/core'

/**
 * How the voice is read: the span of levels in decibels below full scale the
 * rings open out to their whole range, the share of the way the level moves
 * each frame toward a louder frame and toward a quieter one, so a syllable's
 * attack shows within a frame or two while its tail eases, the range in Hz of
 * a speaking voice's lowest harmonic the pitch is read from, and the frequency
 * in Hz a voice's spectrum reads as fully bright at.
 */
const HEARING = { bright: 4000, ceiling: -10, fall: 0.18, floor: -50, rise: 0.6, voiced: [80, 400] } as const

/**
 * The viewer's microphone, opened inside the viewer's press that turns it on
 * and read a frame at a time.
 */
export class Microphone {
  /**
   * How bright the voice sounds, from its spectrum's balance, from zero to one.
   */
  bright = 0.5
  /**
   * How loud the voice is, from zero for silence to one for a loud voice.
   */
  level  = 0
  /**
   * How high the voice sits, from its strongest harmonic in a speaking voice's
   * range, from zero to one.
   */
  pitch  = 0.5

  #analyser : AnalyserNode | null = null
  readonly #media = useUserMedia({ constraints: { audio: true, video: false } })
  #opening  : Promise<void> | null = null
  #samples  = new Float32Array(0)
  #source   : MediaStreamAudioSourceNode | null = null
  #spectrum = new Float32Array(0)
  #stopped  = false

  /**
   * Whether the viewer has allowed the microphone and it is read.
   */
  get heard(): boolean {
    return this.#analyser !== null
  }

  /**
   * Reads one frame of the voice into the level, the pitch, and the
   * brightness, writing into the arrays the analyser was opened with.
   */
  read(): void {
    const analyser = this.#analyser
    if (!analyser) return
    const samples = this.#samples
    analyser.getFloatTimeDomainData(samples)
    let power = 0
    for (let index = 0; index < samples.length; index++) power += samples[index]! ** 2
    const decibels = 10 * Math.log10(power / samples.length + 1e-12)
    const target   = clamp((decibels - HEARING.floor) / (HEARING.ceiling - HEARING.floor))
    this.level    += (target - this.level) * (target > this.level ? HEARING.rise : HEARING.fall)
    if (this.level < 0.05) return
    const spectrum = this.#spectrum
    analyser.getFloatFrequencyData(spectrum)
    const hertz      = analyser.context.sampleRate / analyser.fftSize
    let weighted     = 0
    let total        = 0
    let peak: number = HEARING.voiced[0]
    let strongest    = -Infinity
    for (let bin = 0; bin < spectrum.length; bin++) {
      const decibel = spectrum[bin]!
      const energy  = 10 ** (decibel / 10)
      weighted     += energy * bin
      total        += energy
      const at = bin * hertz
      if (at >= HEARING.voiced[0] && at <= HEARING.voiced[1] && decibel > strongest) {
        strongest = decibel
        peak      = at
      }
    }
    this.bright = clamp(weighted / (total || 1) * hertz / HEARING.bright)
    this.pitch  = clamp((peak - HEARING.voiced[0]) / (HEARING.voiced[1] - HEARING.voiced[0]))
  }

  /**
   * Asks the viewer for the microphone, inside a press, and reads it through
   * `ctx` once allowed, holding the level at zero where the viewer refuses.
   */
  start(ctx: AudioContext): Promise<void> {
    if (this.#analyser) return Promise.resolve()
    this.#opening ??= this.#open(ctx).finally(() => { this.#opening = null })
    return this.#opening
  }

  /**
   * Closes the microphone, stopping every track of its stream.
   */
  stop(): void {
    this.#stopped = true
    this.#source?.disconnect()
    this.#source   = null
    this.#analyser = null
    this.#media.stop()
    this.level = 0
  }

  /**
   * Shares one request across presses and closes the stream if the talk
   * ended while the viewer was answering.
   */
  async #open(ctx: AudioContext): Promise<void> {
    this.#stopped = false
    const stream = await this.#media.start().catch(() => null)
    if (!stream) return
    if (this.#stopped) {
      this.#media.stop()
      return
    }
    this.#source   = ctx.createMediaStreamSource(stream)
    this.#analyser = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 })
    this.#samples  = new Float32Array(this.#analyser.fftSize)
    this.#spectrum = new Float32Array(this.#analyser.frequencyBinCount)
    this.#source.connect(this.#analyser)
  }
}
