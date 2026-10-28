/**
 * The instruments a talk's sounds are made from: a sine under an envelope, a
 * parameter carried along a curve, the opening cue's Morse marks, and a soft
 * mallet on a wooden bar.
 */
import { cubicInOut } from '../../../.vitepress/lib/shared/drawing/timing.ts'

/**
 * How a hum rises, holds, and bends: rising over `rise` seconds, holding its
 * level to `hold`, and moved through `bend`, each a pair of seconds after the
 * start and the frequency in Hz reached by then.
 */
interface Humming {
  bend? : readonly (readonly [seconds: number, hertz: number])[]
  hold? : number
  rise? : number
}

/**
 * One of the opening cue's Morse marks, `length` long at its beacon's pitch
 * unless told otherwise, rising and falling softer than the beacon's own.
 */
export function blip(
  ctx       : BaseAudioContext,
  at        : number,
  out       : AudioNode,
  length    : number,
  level     : number,
  frequency : number = 880
): void {
  hum(ctx, at, out, frequency, level, length + 0.1, { hold: length, rise: 0.02 })
}

/**
 * Carries `param` through `values` over `length` seconds after `at`, an equal
 * share of the way from each to the next in ratio, along `curve`, so a pitch
 * moves as its drawing does.
 */
export function carry(
  param  : AudioParam,
  at     : number,
  length : number,
  values : readonly number[],
  curve  : (share: number) => number = cubicInOut
): void {
  param.setValueCurveAtTime(Float32Array.from({ length: 128 }, (_, index) => {
    const place = curve(index / 127) * (values.length - 1)
    const from  = Math.min(values.length - 2, Math.floor(place))
    return values[from]! * (values[from + 1]! / values[from]!) ** (place - from)
  }), at, length)
}

/**
 * A sine rising over `rise`, holding to `hold`, and dying away by `length`,
 * each in seconds after `at`, its pitch moved through `bend` where one is
 * given, handed back so a caller can carry its pitch.
 */
export function hum(
  ctx       : BaseAudioContext,
  at        : number,
  out       : AudioNode,
  frequency : number,
  level     : number,
  length    : number,
  { bend, rise = 0.03, hold = rise }: Humming = {}
): OscillatorNode {
  const node = new OscillatorNode(ctx, { frequency })
  const gain = new GainNode(ctx, { gain: 0 })
  if (bend) {
    node.frequency.setValueAtTime(frequency, at)
    for (const [seconds, hertz] of bend) node.frequency.exponentialRampToValueAtTime(hertz, at + seconds)
  }
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(level, at + rise)
  gain.gain.setValueAtTime(level, at + hold)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  node.connect(gain).connect(out)
  node.start(at)
  node.stop(at + length + 0.05)
  return node
}

/**
 * A soft mallet on a wooden bar, the talk's second instrument: a sine and a
 * quieter one two octaves up, as a marimba's bar sounds, the upper dying away
 * four times as fast, both struck over 10 ms so it lands without a click.
 */
export function mallet(
  ctx       : BaseAudioContext,
  at        : number,
  out       : AudioNode,
  frequency : number,
  level     : number,
  length    : number = 0.8
): void {
  hum(ctx, at, out, frequency, level, length, { rise: 0.01 })
  hum(ctx, at, out, 4 * frequency, level * 0.3, length / 4, { rise: 0.01 })
}

/**
 * A note shaped by an envelope, the voice most sounds are made from, of
 * `type`, its pitch gliding to `glideTo` where one is given.
 */
export function note(
  ctx       : BaseAudioContext,
  at        : number,
  out       : AudioNode,
  frequency : number,
  length    : number,
  level     : number,
  type      : OscillatorType = 'sine',
  glideTo?  : number
): void {
  const node = new OscillatorNode(ctx, { frequency, type })
  const gain = new GainNode(ctx, { gain: 0.0001 })
  node.frequency.setValueAtTime(frequency, at)
  if (glideTo) node.frequency.exponentialRampToValueAtTime(glideTo, at + length * 0.8)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.03, length / 4))
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  node.connect(gain).connect(out)
  node.start(at)
  node.stop(at + length + 0.05)
}
