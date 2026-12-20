import { SLIDES }                       from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { PORTRAITS, type Speaker }        from '../../../../classroom/presentations/corner/portraits.ts'
import { RECORDING }                      from '../../../lib/shared/talk/recorded.ts'
import { type Stop, chapters, stopAt }    from '../../../lib/shared/talk/recording.ts'

export { PORTRAITS }
export type { Speaker }

/**
 * Total length of the recorded talk in seconds.
 */
export const DURATION = RECORDING.duration

/**
 * Each speaker's display name and palette hue class suffix, matching the team's
 * hues across the site.
 */
export const PEOPLE: Readonly<Record<Speaker, { hue: 'apricot' | 'celadon' | 'ube', name: string }>> = {
  emma   : { hue: 'celadon', name: 'Emma' },
  james  : { hue: 'apricot', name: 'James' },
  kaylee : { hue: 'ube', name: 'Kaylee' }
}

/**
 * The speakers in the order the talk first hands each the floor.
 */
export const SPEAKERS: readonly Speaker[] = [...new Set(SLIDES.map(({ speaker }) => speaker as Speaker))]

/**
 * The name of each slide of the talk, which a reader hears in place of its
 * drawing.
 */
export const NAMES: readonly string[] = SLIDES.map(({ slide }) => slide.name)

/**
 * The master audio filename served under `FOLDER`.
 */
export const FILE = RECORDING.file

/**
 * Transcript lines grouped by slide, keeping their place in the recording.
 */
export const LINES = RECORDING.lines.map((line, index) => ({ ...line, index }))

export type SpokenLine = (typeof LINES)[number]

/**
 * One beat of a chapter, with its offset inside the slide, its start second in
 * the recording, its display name, and the transcript lines spoken during it.
 */
export interface Beat {
  readonly at       : number
  readonly globalAt : number
  readonly index    : number
  readonly lines    : readonly SpokenLine[]
  readonly name     : string
}

/**
 * One chapter of the talk, combining its recording timing, speaker, beats, and
 * transcript lines.
 */
export interface Chapter {
  readonly at        : number
  readonly beats     : readonly Beat[]
  readonly by        : string
  readonly end       : number
  readonly lines     : readonly SpokenLine[]
  readonly n         : number
  readonly seconds   : number
  readonly slideName : string
  readonly speaker   : Speaker
  readonly title     : string
}

/**
 * Each chapter's timing, speaker, beats, and spoken lines.
 */
export const CHAPTERS: readonly Chapter[] = chapters(RECORDING, NAMES).map(({ at, end, text }, index) => {
  const { slide, speaker } = SLIDES[index]!
  const who                = speaker as Speaker
  const starts             = RECORDING.slides[index]!
  const beats: Beat[]      = slide.beats.map((name, beatIndex) => {
    const from  = starts[beatIndex] ?? at
    const to    = starts[beatIndex + 1] ?? end
    // A line spoken just before its beat mark belongs to that beat, matching how the recording sets visual marks.
    const lines = LINES.filter(line => line.at + 0.3 >= from && line.at + 0.3 < to)
    return { at: from - at, globalAt: from, index: beatIndex, lines, name }
  })
  return {
    at        : at,
    beats     : beats,
    by        : PEOPLE[who].name,
    end       : end,
    lines     : LINES.filter(line => line.at >= at && line.at < end),
    n         : index + 1,
    seconds   : end - at,
    slideName : text,
    speaker   : who,
    title     : `${index + 1}. ${text}`
  }
})

/**
 * Every stop of the talk in order, each beat of each slide.
 */
export const STOPS: readonly Stop[] = SLIDES.flatMap(({ slide }, index) =>
  slide.beats.map((_, beat) => ({ beat, slide: index })))

/**
 * The position of `stop` among the talk's stops.
 */
export const indexOfStop = ({ beat, slide }: Stop): number =>
  STOPS.findIndex(stop => stop.beat === beat && stop.slide === slide)

/**
 * Formats seconds as minutes and two-digit seconds (`2:05`).
 */
export const clock = (seconds: number): string =>
  `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`

/**
 * Formats a slide number as two digits (`03`).
 */
export const numbered = (n: number): string => String(n).padStart(2, '0')

/**
 * Returns the palette hue class for a speaker.
 */
export const hueClass = (speaker: Speaker): string => `tm-talk-hue-${PEOPLE[speaker].hue}`

/**
 * Duration in seconds of `beatIndex` within `chapter`.
 */
export const beatSpan = (chapter: Chapter, beatIndex: number): number =>
  (chapter.beats[beatIndex + 1]?.at ?? chapter.seconds) - chapter.beats[beatIndex]!.at

/**
 * The spoken words of a beat joined into a single string.
 */
export const said = (beat: Beat): string => beat.lines.map(line => line.words).join(' ')

/**
 * Resolves a recording timestamp in seconds to its clamped time, stop, and chapter.
 */
export function positionAtTime(seconds: number): { chapter: Chapter, clamped: number, stop: Stop } {
  const clamped = Math.max(0, Math.min(DURATION - 0.01, seconds))
  const stop    = stopAt(RECORDING.slides, clamped)
  return { chapter: CHAPTERS[stop.slide]!, clamped, stop }
}

/**
 * Rounds a normalized ratio to four decimal places so serialized inline styles
 * stay well inside the site's coordinate precision gate.
 */
export const ratio = (value: number): string => String(Math.round(value * 10_000) / 10_000)

/**
 * The second of the original take visible at a moment of the edited master.
 * A chapter begins with the incoming transition. Its first word and the last
 * word can sit inside the chapter, so neither stretches to a chapter boundary.
 * A reader stepping through a paused talk sees each beat at its end.
 */
export function localTime({ beat, slide }: Stop, seconds?: number): number {
  const { recording, rest = 0 } = SLIDES[slide]!
  const from                    = recording.starts[beat]!
  const to                      = recording.starts[beat + 1] ?? recording.total
  if (seconds === undefined) return to
  const starts = RECORDING.slides[slide]!
  const voice  = RECORDING.voices?.[slide]
  const at     = beat === 0 && voice ? voice[0]! : starts[beat]!
  const end    = starts[beat + 1] ?? voice?.[1] ?? RECORDING.slides[slide + 1]?.[0] ?? RECORDING.duration
  const share  = Math.min(1, Math.max(0, (seconds - at) / (end - at)))
  const hold   = beat === starts.length - 1 ? rest : 0
  return from + share * (to - from - hold) + Math.min(hold, Math.max(0, seconds - end))
}
