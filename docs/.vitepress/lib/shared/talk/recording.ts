import { bisectRight } from 'd3-array'

/**
 * One line of the transcript, set to begin `at` seconds into the recording,
 * which ends where the next line begins.
 */
export interface Line {
  readonly at    : number
  readonly words : string
}

/**
 * A recording of one talk as the page reads it, meaning the master file the
 * release carries under `file` and the SHA-256 it is pinned by, the `release`
 * the file is attached to, the `talk` it was recorded from, the seconds it
 * runs, the transcript, and for each slide of the talk the moment each of its
 * beats begins, the first being the slide's own.
 */
export interface Recording {
  readonly duration : number
  readonly file     : string
  readonly lines    : readonly Line[]
  readonly release  : string
  readonly sha256   : string
  readonly slides   : readonly (readonly number[])[]
  readonly talk     : string
}

/**
 * One cue of a WebVTT track, shown from `at` to `end` seconds.
 */
export interface Cue {
  readonly at   : number
  readonly end  : number
  readonly text : string
}

/**
 * A place in the talk, a slide and one of its beats, each counted from zero.
 */
export interface Stop {
  readonly beat  : number
  readonly slide : number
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
const escaped = (text: string): string => text
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll(/\s+/gu, ' ')
  .trim()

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
  `WEBVTT\n\n${cues.map(({ at, end, text }, index) =>
    `${index + 1}\n${stamp(at)} --> ${stamp(end)}\n${escaped(text)}\n`).join('\n')}`

/**
 * The cues of the chapters track, one for each slide from its moment to the
 * next slide's, the last to the recording's end, titled by `names`.
 */
export const chapters = (recording: Recording, names: readonly string[]): Cue[] =>
  recording.slides.map(([at = 0], index) => ({
    at   : at,
    end  : recording.slides[index + 1]?.[0] ?? recording.duration,
    text : names[index] ?? `Slide ${index + 1}`
  }))

/**
 * The cues of the captions track, one for each line of the transcript from its
 * moment to the next line's, the last to the recording's end.
 */
export const captions = (recording: Recording): Cue[] =>
  recording.lines.map(({ at, words }, index) => ({
    at   : at,
    end  : recording.lines[index + 1]?.at ?? recording.duration,
    text : words
  }))

/**
 * The index of the transcript line being spoken at `seconds`, or `-1` before
 * the first.
 */
export const lineAt = (lines: readonly Line[], seconds: number): number =>
  bisectRight(lines.map(({ at }) => at), seconds) - 1

/**
 * The moment `stop` begins in the recording.
 */
export const momentOf = (slides: Recording['slides'], { beat, slide }: Stop): number =>
  slides[slide]![beat]!

/**
 * The stop the recording stands at `seconds` in, which is the first stop
 * before the talk's first moment.
 */
export function stopAt(slides: Recording['slides'], seconds: number): Stop {
  const slide = Math.max(0, bisectRight(slides.map(([at = 0]) => at), seconds) - 1)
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
 * to a tenth of a second.
 */
export const addressOf = (seconds: number): string => `#t=${(Math.round(seconds * 10) / 10).toString()}`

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
  const found                       = slides.length === beats.length
    ? []
    : [`${slides.length} slides are timed where the talk holds ${beats.length}`]
  slides.forEach((moments, slide) => {
    if (moments.length !== beats[slide]) {
      found.push(`slide ${slide + 1} times ${moments.length} beats where it holds ${beats[slide]}`)
    }
  })
  const moments = [...slides.flat(), ...lines.map(({ at }) => at)]
  if (moments.some(at => at < 0 || at >= duration)) found.push('a moment lies outside the recording')
  if (!ordered(slides.flat())) found.push('the slides and beats do not begin in order')
  if (!ordered(lines.map(({ at }) => at))) found.push('the transcript does not run in order')
  if (lines.some(({ words }) => words.trim() === '')) found.push('a transcript line has no words')
  return found
}
