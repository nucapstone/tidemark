import { TALK }      from '../../../../classroom/presentations/1.0/talk/talk.ts'
import type { Stop } from '../../../lib/shared/talk/recording.ts'

/**
 * The name of each slide of the talk, which a reader hears in place of its
 * drawing.
 */
export const NAMES: readonly string[] = TALK.slides.map(({ slide }) => slide.name)

/**
 * Every stop of the talk in order, each beat of each slide.
 */
export const STOPS: readonly Stop[] = TALK.slides.flatMap(({ slide }, index) =>
  slide.beats.map((_, beat) => ({ beat, slide: index })))

/**
 * The position of `stop` among the talk's stops.
 */
export const indexOfStop = ({ beat, slide }: Stop): number =>
  STOPS.findIndex(stop => stop.beat === beat && stop.slide === slide)
