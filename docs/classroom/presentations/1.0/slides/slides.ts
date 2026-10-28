/**
 * The 1.0 talk's slides in order, each with its speaker.
 */
import type { Talk } from '../../deck/deck.ts'
import { CLOSING }   from './closing.ts'
import { FINDINGS }  from './findings.ts'
import { NEXT }      from './next.ts'
import { OPENING }   from './opening.ts'
import { READINGS }  from './readings.ts'
import { REDUCTION } from './reduction.ts'
import { STUDIES }   from './studies.ts'
import { SURVEY }    from './survey.ts'
import { SWATHS }    from './swaths.ts'

export const SLIDES: Talk['slides'] = [
  { slide: OPENING, speaker: 'kaylee' },
  { slide: SURVEY, speaker: 'kaylee' },
  { slide: READINGS, speaker: 'kaylee' },
  { slide: STUDIES, speaker: 'emma' },
  { slide: SWATHS, speaker: 'emma' },
  { slide: REDUCTION, speaker: 'james' },
  { slide: FINDINGS, speaker: 'james' },
  { slide: NEXT, speaker: 'emma' },
  { slide: CLOSING, speaker: 'james' }
]
