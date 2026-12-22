/**
 * The question, its readers and the measurements that came before it.
 */
import { MEASUREMENT } from '../slides/measurement.ts'
import { RECORDING }   from '../slides/opening-said.ts'
import { OPENING }     from '../slides/opening.ts'
import { OTHERS }      from '../slides/others.ts'
import { TAKE }        from '../slides/readers-motion.ts'
import { READERS }     from '../slides/readers.ts'

const LEVEL = { starts: [0, 7.3, 14.58, 17.82, 23.7], total: 28.36 }
const GLOBE = { starts: [0, 3.66, 13.58, 23.14, 28.98], total: 34.62 }

export const QUESTION = [
  { recording: RECORDING, rest: 0.9, slide: OPENING, speaker: 'emma' },
  { recording: TAKE, slide: READERS, speaker: 'kaylee' },
  { recording: LEVEL, slide: MEASUREMENT, speaker: 'emma' },
  { recording: GLOBE, slide: OTHERS, speaker: 'emma' }
] as const
