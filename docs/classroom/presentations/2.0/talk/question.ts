/**
 * The question, its readers and the measurements that came before it.
 */
import { RECORDING as LEVEL } from '../slides/measurement-said.ts'
import { RECORDING } from '../slides/opening-said.ts'
import { TAKE } from '../slides/readers-motion.ts'
import { REST, TAKE as STUDIES } from '../slides/studies.ts'

export const QUESTION = [
  {
    beats: ['The team', 'The partner', 'The question'],
    name: 'Opening',
    recording: RECORDING,
    rest: 0.9,
    speaker: 'emma'
  },
  {
    beats: ['The forecast', 'The cost', "The lab's gauges", 'The survey'],
    name: "Who reads Maine's tide",
    recording: { ...TAKE, total: TAKE.total + 0.9 },
    rest: 0.9,
    speaker: 'kaylee'
  },
  {
    beats: ['The gauge', 'The survey', 'SWOT', 'The equation', 'The bar'],
    name: 'One number, read two ways',
    recording: LEVEL,
    rest: 0.9,
    speaker: 'emma'
  },
  {
    beats: ['The orbit', 'Bass Strait', 'The East Coast', 'The Atlantic', 'Maine'],
    name: 'What others measured',
    recording: STUDIES,
    rest: REST,
    speaker: 'emma'
  }
] as const
