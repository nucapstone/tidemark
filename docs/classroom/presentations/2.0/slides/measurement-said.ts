/**
 * The take slide 3 was spoken in: the second each of its beats opens at and the
 * second it ends.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 7.3, 14.58, 17.82, 23.7], total: 28.36 }

/**
 * Where the recorded talk plays each of the take's beat openings, and its end:
 * seconds from the end of the change into the slide.
 */
export const TALKED = [0.08, 6.69, 13.51, 16.56, 22.31, 26.74] as const
