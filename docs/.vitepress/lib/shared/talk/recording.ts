import { bisector, bisectRight } from 'd3-array'

/**
 * One line of the transcript, set to begin `at` seconds into the recording,
 * which ends at the next line or the end of that speaker's voice.
 */
export interface Line {
  readonly at: number
  readonly words: string
}

/**
 * A recording of one talk as the page reads it, meaning the master file the
 * release carries under `file` and the SHA-256 it is pinned by, the `release`
 * the file is attached to, the `talk` it was recorded from, the seconds it
 * runs, the transcript, and for each slide of the talk the moment each of its
 * beats begins, the first being the slide's own.
 */
export interface Recording {
  /**
   * The version the talk's findings are as of, which the pages naming the talk
   * state and which can be earlier than the `release` holding the file.
   */
  readonly asOf?: string
  readonly duration: number
  readonly file: string
  readonly lines: readonly Line[]
  readonly release: string
  readonly sha256: string
  readonly slides: readonly (readonly number[])[]
  readonly talk: string
  /** The loudness of each take in decibels, relative to the file, which sets the light of its voice rings. */
  readonly loudness?: readonly number[]
  /** The start and end of the voice on each slide, inside its chapter. */
  readonly voices?: readonly (readonly number[])[]
}

/**
 * One cue of a WebVTT track, shown from `at` to `end` seconds.
 */
export interface Cue {
  readonly at: number
  readonly end: number
  readonly text: string
}

/**
 * A place in the talk, a slide and one of its beats, each counted from zero.
 */
export interface Stop {
  readonly beat: number
  readonly slide: number
}

/**
 * The fragment a shared address carries the moment in, as the W3C's Media
 * Fragments name it, such as `#t=83.5`.
 */
const FRAGMENT = /^#t=(\d+(?:\.\d+)?)$/u

/**
 * Escapes the characters a WebVTT cue's text may not hold, since `<` opens a
 * tag, `&` a reference, and `-->` ends the timing line.
 */
const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll(/\s+/gu, ' ').trim()

/**
 * Writes `seconds` as a WebVTT timestamp, `00:01:23.500`.
 */
export function stamp(seconds: number): string {
  const whole = Math.round(seconds * 1000)
  const parts = [Math.floor(whole / 3_600_000), Math.floor(whole / 60_000) % 60, Math.floor(whole / 1000) % 60]
  return `${parts.map(part => String(part).padStart(2, '0')).join(':')}.${String(whole % 1000).padStart(3, '0')}`
}

/**
 * Writes a WebVTT file of `cues`, each numbered, in the order given.
 */
export const track = (cues: readonly Cue[]): string =>
  `WEBVTT\n\n${cues
    .map(({ at, end, text }, index) => `${index + 1}\n${stamp(at)} --> ${stamp(end)}\n${escaped(text)}\n`)
    .join('\n')}`

/**
 * The cues of the chapters track, one for each slide from its moment to the
 * next slide's, the last to the recording's end, titled by `names`.
 */
export const chapters = (recording: Recording, names: readonly string[]): Cue[] =>
  recording.slides.map(([at = 0], index) => ({
    at: at,
    end: recording.slides[index + 1]?.[0] ?? recording.duration,
    text: names[index] ?? `Slide ${index + 1}`
  }))

/**
 * The cues of the captions track, one for each line of the transcript from its
 * moment to the next line or the end of the voice on that slide.
 */
export const captions = (recording: Recording): Cue[] =>
  recording.lines.map(({ at, words }, index) => ({
    at: at,
    end: Math.min(recording.lines[index + 1]?.at ?? recording.duration, voiceEnd(recording.voices, at)),
    text: words
  }))

/**
 * Where the voice speaking a line ends. In an uncut recording each line
 * runs until the following one, or the end of the recording.
 */
function voiceEnd(voices: Recording['voices'], at: number): number {
  if (!voices) return Number.POSITIVE_INFINITY
  const index = bisector<readonly number[], number>(pair => pair[0]!).right(voices, at) - 1
  return voices[index]?.[1] ?? 0
}

/**
 * The index of the transcript line being spoken at `seconds`, or `-1` during
 * the opening, the pauses between voices and the outro.
 */
export function lineAt(lines: readonly Line[], seconds: number, voices?: Recording['voices']): number {
  const index = bisector<Line, number>(({ at }) => at).right(lines, seconds) - 1
  return index >= 0 && seconds < voiceEnd(voices, lines[index]!.at) ? index : -1
}

/**
 * The stop the recording stands at `seconds` in, which is the first stop
 * before the talk's first moment.
 */
export function stopAt(slides: Recording['slides'], seconds: number): Stop {
  const slide = Math.max(
    0,
    bisectRight(
      slides.map(([at = 0]) => at),
      seconds
    ) - 1
  )
  return { beat: Math.max(0, bisectRight(slides[slide]!, seconds) - 1), slide }
}

/**
 * Reads the moment a page's address carries after its hash, or `undefined`
 * where it carries none.
 */
export const heldIn = (hash: string): number | undefined => {
  const [, seconds] = FRAGMENT.exec(hash) ?? []
  return seconds === undefined ? undefined : Number(seconds)
}

/**
 * Writes `seconds` as the fragment of the address that opens a page there,
 * to a millisecond, the same precision as the tracks.
 */
export const addressOf = (seconds: number): string => `#t=${Math.round(seconds * 1000) / 1000}`

/** The second the recording starts from, past the digital silence opening the master. */
export const FIRST_SOUND = 0.55

/**
 * The second the page stands at in `player`, which is the start while the player
 * rests on the first sound ahead of a press.
 */
export function standingAt(player: HTMLAudioElement | undefined): number {
  const at = player?.currentTime ?? 0
  return player?.paused && Math.abs(at - FIRST_SOUND) < 0.01 ? 0 : at
}

/**
 * Whether every moment of `list` comes after the one before it.
 */
const ordered = (list: readonly number[]): boolean => list.every((at, index) => index === 0 || at > list[index - 1]!)

/**
 * Lists what the inputs get wrong against the talk they were recorded from,
 * whose slides hold `beats` beats each: a slide or a beat without a moment, a
 * moment out of order or past the recording's end, and a line out of order or
 * without words.
 */
export function problems(recording: Recording, beats: readonly number[]): string[] {
  const { duration, lines, slides } = recording
  const found =
    slides.length === beats.length ? [] : [`${slides.length} slides are timed where the talk holds ${beats.length}`]
  slides.forEach((moments, slide) => {
    if (moments.length !== beats[slide]) {
      found.push(`slide ${slide + 1} times ${moments.length} beats where it holds ${beats[slide]}`)
    }
  })
  if (recording.voices) {
    if (recording.voices.length !== slides.length) found.push('each chapter needs one voice interval')
    recording.voices.forEach((pair, index) => {
      const [begin, end] = pair
      const starts = slides[index]
      const next = slides[index + 1]?.[0] ?? duration
      if (
        pair.length !== 2 ||
        !starts?.length ||
        begin === undefined ||
        end === undefined ||
        !(starts[0]! <= begin && begin < (starts[1] ?? end) && end > starts.at(-1)! && end <= next)
      ) {
        found.push(`slide ${index + 1} has a voice outside its first or last beat`)
      }
    })
  }
  const moments = [...slides.flat(), ...lines.map(({ at }) => at)]
  if (moments.some(at => at < 0 || at >= duration)) found.push('a moment lies outside the recording')
  if (!ordered(slides.flat())) found.push('the slides and beats do not begin in order')
  if (!ordered(lines.map(({ at }) => at))) found.push('the transcript does not run in order')
  if (lines.some(({ words }) => words.trim() === '')) found.push('a transcript line has no words')
  return found
}
