/**
 * The step-through plays the opening's E5 beacon, a voice for each change
 * of slide and the closing's four rings. The recorded talk already carries
 * these sounds in its master and plays that track alone.
 */
import type { Sounds, Voice }      from '../../sound/sound.ts'
import { blip, hum, mallet, note } from '../../sound/voices.ts'
import { seeded }                  from '../../stage/random.ts'

const A = 220
const B = 246.94
const C = 277.18
const E = 329.63
const F = 369.99

/**
 * The wash under the first and last cues rises with the water. The same
 * spread of soft tones plays on every visit.
 */
function wash(ctx: BaseAudioContext, at: number, out: AudioNode, rise: number, length: number): void {
  const random = seeded(313)
  for (let k = 0; k < 28; k++) {
    const pitch = 95 * 2 ** (3.5 * random())
    hum(ctx, at, out, pitch, 0.003, length, { rise, bend: [[rise, pitch * 1.55]] })
  }
}

const CUES: Sounds['cues'] = {
  /** The ten marks spell SWOT in Morse on a 90 millisecond unit. */
  s01StaffFrame(ctx, at, out) {
    let now = at + 0.63
    for (const symbol of '... .-- --- -') {
      if (symbol === ' ') {
        now += 0.18
        continue
      }
      const length = symbol === '.' ? 0.09 : 0.27
      hum(ctx, now, out, 2 * E, 0.058, length, { hold: length - 0.006, rise: 0.006 })
      now += length + 0.09
    }
    wash(ctx, at + 0.63, out, 1.95, 3.6)
    hum(ctx, at + 0.63, out, A / 2, 0.04, 3.72, { hold: 2.7, rise: 1.4 })
    note(ctx, at + 3.96, out, E, 0.43, 0.04, 'sine', 2 * A)
  },

  /** Each ring descends a step before the last chord opens from A1 to A5. */
  outroLastDrop(ctx, at, out) {
    hum(ctx, at + 0.52, out, E * 3, 0.028, 0.25, { rise: 0.018 })
    hum(ctx, at + 0.52, out, A / 2, 0.05, 0.4)
    wash(ctx, at + 0.52, out, 1.38, 3.08)
    for (const [k, pitch] of [E, C, B, A].entries()) {
      hum(ctx, at + 0.52 + 0.28 * k, out, 2 * pitch, 0.04, 0.9)
    }
    const chord = [A / 4, A / 2, C / 2, E / 2, A, C, E, F, 2 * A, 2 * B, 2 * C, 2 * E, 3 * A, 4 * A]
    for (const [k, pitch] of chord.entries()) {
      hum(ctx, at + 2.9, out, pitch, 0.018, 3.67, { hold: 0.36, rise: 0.025 + k * 0.0034 })
    }
  }
}

const TRANSITIONS: Sounds['transitions'] = {
  /** The lab rings pluck their notes in order, then the four anchors answer. */
  s12EachPlucks(ctx, at, out) {
    const scale = [A, B, C, E, F, 2 * A]
    for (let k = 0; k < 21; k++) {
      const when = 0.13 + 0.594 * k / 20
      mallet(ctx, at + when, out, scale[Math.floor(k / 3.5)]!, 0.012, 1.25 - when)
    }
    for (const [k, pitch] of [A, C, E, 2 * A].entries()) {
      mallet(ctx, at + 0.52 + 0.091 * k, out, pitch / 2, 0.024)
      blip(ctx, at + [1.47, 1.524, 1.564, 1.59][k]!, out, 0.07, 0.026, pitch)
    }
    for (const pitch of [A, E]) hum(ctx, at, out, pitch / 2, 0.023, 2.75, { hold: 1.6, rise: 0.8 })
  },

  /** Three pilings land on A, C sharp and E as the datum runs out. */
  s23PierRises(ctx, at, out) {
    hum(ctx, at + 0.15, out, A / 2, 0.034, 1.8, { bend: [[0.95, A]], hold: 1.1 })
    for (const [k, pitch] of [A, C, E].entries()) mallet(ctx, at + 0.6 + k * 0.26, out, pitch, 0.035)
    mallet(ctx, at + 1.55, out, 2 * A, 0.022, 0.55)
    hum(ctx, at + 1.1, out, A / 2, 0.026, 1.15, { rise: 0.65 })
  },

  /** The view rises a fourth over the pier and an octave over the globe. */
  s34UpAndOut(ctx, at, out) {
    for (const pitch of [A, E]) {
      hum(ctx, at, out, pitch, 0.032, 1.8, { bend: [[0.9, pitch * 4 / 3]], hold: 1.1 })
      hum(ctx, at + 3.1, out, pitch / 2, 0.03, 0.6)
    }
    mallet(ctx, at + 0.95, out, E, 0.03)
    hum(ctx, at + 1.7, out, 2 * A, 0.023, 1.95, { bend: [[1.4, 4 * A]], hold: 0.55 })
    mallet(ctx, at + 3.1, out, A, 0.035, 0.6)
  },

  /** The pass touches E and C sharp as it crosses the two rules. */
  passRules(ctx, at, out) {
    hum(ctx, at + 0.05, out, A, 0.034, 1.6, { bend: [[0.8, E]], hold: 0.8 })
    blip(ctx, at + 0.92, out, 0.09, 0.036, 2 * E)
    blip(ctx, at + 1.28, out, 0.09, 0.036, 2 * C)
    note(ctx, at + 1.75, out, A / 2, 0.24, 0.042)
  },

  /** A strike sounds on each turn before the coin lands on a low fifth. */
  coinTurns(ctx, at, out) {
    hum(ctx, at + 0.1, out, A / 2, 0.034, 1.8, { bend: [[1.25, A]], hold: 1.25 })
    for (const t of [0.34, 0.74, 1.14]) mallet(ctx, at + t, out, E, 0.03, 0.42)
    for (const pitch of [A, E]) hum(ctx, at + 1.44, out, pitch / 2, 0.034, 0.5)
  },

  /** Each gauge sounds the next step up the scale along the coast. */
  coastFollow(ctx, at, out) {
    for (const [k, pitch] of [A, B, C, 293.66, E, F, 415.3, 2 * A].entries()) {
      hum(ctx, at + 0.1 + k * 1.2 / 7, out, pitch, 0.026, 0.55, { hold: 0.15 })
    }
    hum(ctx, at + 1.2, out, E, 0.022, 1.16, { rise: 0.28 })
    mallet(ctx, at + 1.6, out, A / 2, 0.042)
  },

  /** The four falling drops answer the rising passes. */
  s78Rain(ctx, at, out) {
    hum(ctx, at + 0.1, out, E / 2, 0.03, 1.44, { bend: [[1.2, 2 * A]], hold: 1.2, rise: 0.44 })
    for (const [k, pitch] of [4 * E, 4 * C, 4 * A, 2 * E].entries()) {
      note(ctx, at + 0.7 + 0.15 * k, out, pitch, 0.39, 0.036)
    }
  },

  /** A descending run of mallets thins out as the streams reach the gauges. */
  s89Stream(ctx, at, out) {
    hum(ctx, at, out, A / 2, 0.037, 2.45, { hold: 1.9, rise: 0.32 })
    for (const [k, pitch] of [4 * A, 2 * F, 2 * E, 2 * C, 2 * B, 2 * A, F, E, C, A].entries()) {
      mallet(ctx, at + 0.3 + 1.6 * (k / 9) ** 1.45, out, pitch, 0.026, 0.52)
    }
    hum(ctx, at + 1.9, out, E / 2, 0.03, 0.54)
  },

  /** The staff climbs four notes over the rising sea. */
  s910Rise(ctx, at, out) {
    hum(ctx, at + 0.3, out, A / 2, 0.038, 1.95, { bend: [[1.25, E / 2]], hold: 1.25 })
    for (const [k, pitch] of [A, C, E, 2 * A].entries()) {
      mallet(ctx, at + 0.4 + 0.28 * k, out, pitch, 0.03)
    }
    note(ctx, at + 1.5, out, E, 0.74, 0.035)
  },

  /** Two drops lead the octave that fills the bar. */
  s1011SeaFills(ctx, at, out) {
    for (const t of [0.12, 0.46]) note(ctx, at + t, out, 2 * E, 0.32, 0.037, 'sine', 2 * A)
    for (const pitch of [A / 2, E / 2, A]) {
      hum(ctx, at + 0.84, out, pitch, 0.023, 1.5, { bend: [[1.2, 2 * pitch]], hold: 1.2 })
    }
    for (const pitch of [C, E]) hum(ctx, at + 1.96, out, pitch, 0.024, 0.4)
    mallet(ctx, at + 2.1, out, A, 0.04, 0.28)
  },

  /** Three blocks land, then the label and the title turn. */
  s1112BarStacks(ctx, at, out) {
    for (const [k, pitch] of [A, C, E].entries()) mallet(ctx, at + 0.83 + k / 4, out, pitch, 0.04)
    mallet(ctx, at + 1.59, out, 2 * A, 0.025)
    hum(ctx, at + 1.83, out, A / 2, 0.047, 1.56)
  },

  /** Ten quickening beacon marks run off the rail over a falling octave. */
  s1213RailTurns(ctx, at, out) {
    note(ctx, at, out, 2 * A, 0.65, 0.022)
    for (const pitch of [A, E]) {
      hum(ctx, at + 0.12, out, pitch, 0.025, 2, { bend: [[1.68, pitch / 2]], hold: 1.68 })
      hum(ctx, at + 1.75, out, pitch / 2, 0.03, 0.61)
    }
    for (let k = 0; k < 10; k++) blip(ctx, at + 0.7 + Math.sqrt(k / 9), out, 0.035, 0.021, 2 * E)
  }
}

/**
 * A quick replay can reach the next cue while the closing chord still
 * rings. Each press gets its own gain from the page's output. Fade the
 * preceding press on that same clock just before the new one sounds.
 */
const LAST = new WeakMap<BaseAudioContext, AudioParam>()

function single(voices: Sounds['cues']): Sounds['cues'] {
  const set: Record<string, Voice> = {}
  for (const [name, play] of Object.entries(voices)) {
    set[name] = (ctx, at, out) => {
      const level = (out as Partial<GainNode>).gain
      const prior = LAST.get(ctx)
      if (prior && prior !== level) {
        prior.setValueAtTime(prior.value, ctx.currentTime)
        prior.linearRampToValueAtTime(0, Math.min(at, ctx.currentTime + 0.01))
      }
      if (level) LAST.set(ctx, level)
      else LAST.delete(ctx)
      play(ctx, at, out)
    }
  }
  return set
}

/**
 * The loudest 400 milliseconds of each synthesized voice in LUFS, estimated
 * from the stereo sine envelopes at 48 kHz before the output compressor.
 */
export const SOUNDS: Sounds = {
  cues        : single(CUES),
  transitions : single(TRANSITIONS),
  loudest     : {
    coastFollow    : -32.0,
    coinTurns      : -30.0,
    outroLastDrop  : -24.5,
    passRules      : -30.2,
    s01StaffFrame  : -24.6,
    s1011SeaFills  : -28.6,
    s1112BarStacks : -33.1,
    s1213RailTurns : -29.0,
    s12EachPlucks  : -28.7,
    s23PierRises   : -29.0,
    s34UpAndOut    : -27.3,
    s78Rain        : -29.6,
    s89Stream      : -29.1,
    s910Rise       : -28.7
  }
}
