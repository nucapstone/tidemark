import { SLIDES }              from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { RECORDING }           from '../../../lib/shared/talk/recorded.ts'
import { type Stop, chapters } from '../../../lib/shared/talk/recording.ts'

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

/**
 * Each chapter's title, speaker, opening second, and spoken lines.
 */
export const CHAPTERS = chapters(RECORDING, NAMES).map(({ at, end, text }, index) => {
  const { speaker } = SLIDES[index]!
  const name        = speaker[0]!.toUpperCase() + speaker.slice(1)
  return {
    at    : at,
    by    : name,
    lines : LINES.filter(line => line.at >= at && line.at < end),
    title : `${index + 1}. ${text}`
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
