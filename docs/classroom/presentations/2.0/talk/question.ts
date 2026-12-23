/**
 * The question, its readers and the measurements that came before it.
 */
import { RECORDING as LEVEL } from '../slides/measurement-said.ts'
import { MEASUREMENT } from '../slides/measurement.ts'
import { RECORDING } from '../slides/opening-said.ts'
import { OPENING } from '../slides/opening.ts'
import { OTHERS } from '../slides/others.ts'
import { TAKE } from '../slides/readers-motion.ts'
import { READERS } from '../slides/readers.ts'
import { REST, TAKE as STUDIES } from '../slides/studies.ts'

export const QUESTION = [
  { recording: RECORDING, rest: 0.9, slide: OPENING, speaker: 'emma' },
  { recording: { ...TAKE, total: TAKE.total + 0.9 }, rest: 0.9, slide: READERS, speaker: 'kaylee' },
  { recording: LEVEL, rest: 0.9, slide: MEASUREMENT, speaker: 'emma' },
  { recording: STUDIES, rest: REST, slide: OTHERS, speaker: 'emma' }
] as const
