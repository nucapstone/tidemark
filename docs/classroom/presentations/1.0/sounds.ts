/**
 * The talk's sounds, each from the opening cue's family of sines in A major,
 * from its drone's low A to its beacon's high one, rising softly and dying
 * away, with a soft mallet where something lands: the two cues' voices and one
 * for each transition, each beside the loudness it was measured at.
 */
import { smoothstep }          from '../../../.vitepress/lib/shared/timing.ts'
import * as sound              from '../sound/sound.ts'
import * as voices             from '../sound/voices.ts'
import { seeded }              from '../stage/random.ts'
import { COAST_CARRIES, DROP } from './transitions/coast-carries.ts'

type Voices = Record<string, sound.Voice>

/**
 * The cues' voices: the closing's flood and the opening's Morse.
 */
const CUES: Voices = {
  /**
   * The closing cue: the opening's A chord rising an octave with the water,
   * its C sharp and E opening over it as the water breaks over the top, then
   * sinking away faster and faster as the glass drains, and three soft notes as
   * the last beads run, about four seconds.
   */
  floodA(ctx, at, out) {
    for (const [hertz, level] of [[110, 0.034], [164.8, 0.025], [220, 0.025]] as const) {
      const node = voices.hum(ctx, at + 0.1, out, hertz, level, 3.9, { hold: 2.1, rise: 1.2 })
      voices.carry(node.frequency, at + 0.12, 1.28, [hertz, 2 * hertz], smoothstep)
      voices.carry(node.frequency, at + 1.62, 2.3, [2 * hertz, hertz], share => share ** 1.5)
    }
    for (const [hertz, level] of [[277.2, 0.03], [329.6, 0.03], [440, 0.025], [659.3, 0.01]] as const) {
      voices.hum(ctx, at + 1.3, out, hertz, level, 2, { hold: 0.4, rise: 0.12 })
    }
    for (const [after, hertz] of [[3, 659.3], [3.35, 554.4], [3.75, 440]] as const) {
      voices.note(ctx, at + after, out, hertz, 0.7, 0.021)
    }
  },

  /**
   * The opening cue: S, W, O, and T in Morse at a beacon's pitch over a low
   * drone, then the drone opening into a chord, about four and a half seconds.
   */
  morse(ctx, at, out) {
    const unit = 0.09
    let time   = at + 0.1
    for (const letter of ['...', '.--', '---', '-']) {
      for (const mark of letter) {
        const length = mark === '.' ? unit : 3 * unit
        const node   = new OscillatorNode(ctx, { frequency: 880 })
        const gain   = new GainNode(ctx)
        gain.gain.setValueAtTime(0.0001, time)
        gain.gain.linearRampToValueAtTime(0.08, time + 0.006)
        gain.gain.setValueAtTime(0.08, time + length - 0.006)
        gain.gain.linearRampToValueAtTime(0.0001, time + length)
        node.connect(gain).connect(out)
        node.start(time)
        node.stop(time + length + 0.02)
        time += length + unit
      }
      time += 2 * unit
    }
    voices.note(ctx, at, out, 110, 3.6, 0.04)
    voices.note(ctx, at, out, 164.8, 3.6, 0.03)
    for (const hertz of [220, 277.2, 329.6, 440]) voices.note(ctx, time + 0.1, out, hertz, 1.4, 0.04)
  }
}
/**
 * The seconds after the start where the coast's transition lands its five
 * marks.
 */
const DROPS = [0, 1, 2, 3, 4].map(k =>
  (DROP.first + DROP.apart * k + DROP.fall) * COAST_CARRIES.duration / 1000)
/**
 * Each sound's own trim in decibels, so that at full level it peaks near -26
 * LUFS, under the compressor's threshold, and the gain `levelOf` sets from
 * `LOUDEST` stays close to one.
 */
const TRIM: Readonly<Record<string, number>> = {
  bowFallB     : 0.7,
  breathDroneD : -0.7,
  coastTapeC   : -0.3,
  diveWhooshA  : -1.5,
  levelRunD    : -3.5,
  liftGlideA   : -3.8,
  markFlightA  : -2.2,
  woodKnocksC  : 0.4
}
/**
 * Each transition's sound.
 */
const TRANSITIONS: Voices = {
  /**
   * The coast carried over: the opening's drone swelling with a soft A over it
   * as the coastline is carried over, and five beacon marks, Morse for 5, as
   * the marks land.
   */
  coastTapeC(ctx, at, out) {
    for (const [hertz, gain] of [[110, 0.035], [164.8, 0.025]] as const) {
      voices.hum(ctx, at, out, hertz, gain, 2.6, { hold: 1.8, rise: 0.8 })
    }
    voices.hum(ctx, at + 0.1, out, 440, 0.03, 1.6, { hold: 1, rise: 0.6 })
    DROPS.forEach((land, k) => voices.blip(ctx, at + land - 0.02, out, 0.06, 0.045 * 0.85 ** k))
  },

  /**
   * One mark lifts: a fifth gliding up an octave as the mark rises with the
   * frame, the chord's C sharp joining as it turns into the sensor, and a low
   * tone sliding down an octave as the piling runs to the foot.
   */
  liftGlideA(ctx, at, out) {
    for (const [hertz, gain] of [[220, 0.06], [329.6, 0.025]] as const) {
      const tone = voices.hum(ctx, at, out, hertz, gain, 2.2, { hold: 1.5, rise: 0.4 })
      voices.carry(tone.frequency, at + 0.04, 1.6, [hertz, 2 * hertz])
    }
    voices.hum(ctx, at + 0.9, out, 554.4, 0.025, 1.4, { hold: 0.8, rise: 0.5 })
    const low = voices.hum(ctx, at + 1.24, out, 220, 0.04, 1, { hold: 0.5, rise: 0.15 })
    voices.carry(low.frequency, at + 1.24, 0.6, [220, 110])
  },

  /**
   * z reels in: notes from either end of the scale taking turns, closer and
   * closer together as they reel in toward the middle, the opening's chord
   * swelling as the bar swells round, and a last A as the mark settles.
   */
  bowFallB(ctx, at, out) {
    for (const [k, hertz] of [659.3, 220, 554.4, 246.9, 493.9, 277.2].entries()) {
      voices.note(ctx, at + 0.08 + Math.sqrt(k / 6), out, hertz, 0.5, 0.045)
    }
    for (const hertz of [220, 277.2, 329.6]) {
      voices.hum(ctx, at + 0.72, out, hertz, 0.025, 1.5, { hold: 0.8, rise: 0.5 })
    }
    voices.note(ctx, at + 1.45, out, 440, 0.9, 0.045)
  },

  /**
   * The mark takes flight: four tones closing on the A as the rings close in on
   * the goal, then one tone swinging down and up again with SWOT's flight, and
   * the open fifth under it as SWOT settles on its pass.
   */
  markFlightA(ctx, at, out) {
    for (const [k, hertz] of [220, 277.2, 329.6, 659.3].entries()) {
      const from = at + 0.05 + 0.096 * k
      const tone = voices.hum(ctx, from, out, hertz, 0.03, 1.1, { hold: 0.6, rise: 0.15 })
      voices.carry(tone.frequency, from, 0.72, [hertz, 440])
    }
    const swing = voices.hum(ctx, at + 0.75, out, 440, 0.05, 1.8, { hold: 1.3, rise: 0.3 })
    voices.carry(swing.frequency, at + 0.96, 1.15, [440, 329.6, 440])
    for (const hertz of [220, 329.6]) {
      voices.hum(ctx, at + 1.9, out, hertz, 0.035, 1.1, { hold: 0.4, rise: 0.25 })
    }
  },

  /**
   * Dive down: the high A lit as pass 520's track lights, then a fifth diving
   * two octaves along the camera's own path, swelling as it speeds, into the
   * low chord as the dive comes to rest.
   */
  diveWhooshA(ctx, at, out) {
    voices.hum(ctx, at, out, 880, 0.02, 0.9, { hold: 0.45, rise: 0.3 })
    for (const [hertz, gain] of [[440, 0.05], [659.3, 0.025]] as const) {
      const tone = voices.hum(ctx, at + 0.06, out, hertz, gain, 2.1, { hold: 1, rise: 0.35 })
      voices.carry(tone.frequency, at + 0.063, 2, [hertz, hertz / 4], DIVE)
    }
    for (const hertz of [110, 164.8, 220, 277.2]) {
      voices.hum(ctx, at + 1.3, out, hertz, 0.03, 1.3, { hold: 0.6, rise: 0.4 })
    }
  },

  /**
   * Bins become cards: the opening's drone, a beacon mark as each block lands,
   * each a step lower as it tucks in under the first, and a long mark as the
   * deck squares up, the drone held until it has. Each mark starts on the frame
   * of a 30 frame a second film that first shows its block on its card, less
   * the 6 ms the page's compressor holds every sound back.
   */
  woodKnocksC(ctx, at, out) {
    const frame = (m: number): number => at + (m - 1) / 30 - 0.006
    for (const [hertz, gain] of [[110, 0.03], [164.8, 0.02]] as const) {
      voices.hum(ctx, at, out, hertz, gain, 2.6, { hold: 63 / 30, rise: 0.6 })
    }
    for (const [k, m] of [36, 39, 41, 44, 46, 48].entries()) {
      voices.blip(ctx, frame(m), out, 0.04, 0.045, [880, 740, 659.3, 554.4, 493.9, 440][k])
    }
    voices.blip(ctx, frame(56), out, 8 / 30, 0.035, 440)
  },

  /**
   * Machias runs level: two tones a few hertz apart, beating as the record
   * swings and slower as it calms until they sound as one as it lies flat, and
   * the opening's chord opening round them as the band opens.
   */
  levelRunD(ctx, at, out) {
    voices.hum(ctx, at, out, 440, 0.035, 2.5, { hold: 1.8, rise: 0.3 })
    const tone = voices.hum(ctx, at, out, 446, 0.035, 2.5, { hold: 1.8, rise: 0.3 })
    voices.carry(tone.frequency, at + 0.3, 1.45, [446, 440.02])
    for (const [hertz, gain] of [[220, 0.03], [329.6, 0.025], [554.4, 0.02]] as const) {
      voices.hum(ctx, at + 1.19, out, hertz, gain, 1.4, { hold: 0.6, rise: 0.5 })
    }
  },

  /**
   * Points rise: mallet notes falling like the points onto the line, its E
   * parting into two tones that rise to the horizon, and the opening's low A
   * chord with the mallet's A and E as the arms land.
   */
  breathDroneD(ctx, at, out) {
    const random = seeded(143)
    const scale  = [659.3, 554.4, 493.9, 440, 370, 329.6]
    for (let k = 0; k < 9; k++) {
      const when = at + 0.04 + 0.62 * k / 9 + 0.03 * random()
      voices.mallet(ctx, when, out, scale[Math.min(5, Math.floor(k * 6 / 9 + random()))]!, 0.03, 0.4)
    }
    for (const to of [[329.6, 277.2, 329.6], [329.6, 440, 554.4]]) {
      const tone = voices.hum(ctx, at + 0.44, out, 329.6, 0.032, 1.7, { hold: 1, rise: 0.3 })
      voices.carry(tone.frequency, at + 0.44, 1.32, to)
    }
    for (const hertz of [110, 164.8, 220]) {
      voices.hum(ctx, at + 1.36, out, hertz, 0.03, 1.2, { hold: 0.5, rise: 0.4 })
    }
    for (const hertz of [220, 329.6]) voices.mallet(ctx, at + 1.76, out, hertz, 0.035, 1)
  }
}
/**
 * The talk's sounds, each transition's under its own trim.
 */
export const SOUNDS: sound.Sounds = {
  cues        : CUES,
  // The loudest 400 ms of each cue and of the one transition sound not at -26 LUFS, rendered offline through
  // the page's output at full level, where the other seven measure -26.0.
  loudest     : { floodA: -24.1, morse: -22.1, woodKnocksC: -26.1 },
  transitions : Object.fromEntries(
    Object.entries(TRANSITIONS).map(([name, voice]) => [name, trimmed(voice, TRIM[name] ?? 0)])
  )
}

/**
 * `voice` played `decibels` louder or quieter.
 */
function trimmed(voice: sound.Voice, decibels: number): sound.Voice {
  return (ctx, at, out) => {
    const trim = new GainNode(ctx, { gain: 10 ** (decibels / 20) })
    trim.connect(out)
    voice(ctx, at, trim)
  }
}

/**
 * The camera's path as a share of its dive, which `diveDown` draws and its
 * sound follows.
 */
export const DIVE = (share: number): number => smoothstep(1 - (1 - share) ** 1.35)
