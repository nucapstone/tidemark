/**
 * The targets, the missed gauges, the tests and the next steps.
 */
import { RECORDING as CASES }   from '../slides/casebook-said.ts'
import { CASEBOOK }             from '../slides/casebook.ts'
import { RECORDING as CLOSE }   from '../slides/closing-said.ts'
import { CLOSING }              from '../slides/closing.ts'
import { RECORDING as PLAN }    from '../slides/next-said.ts'
import { NEXT }                 from '../slides/next.ts'
import { RECORDING as TARGETS } from '../slides/targets-said.ts'
import { TARGETS_SLIDE }        from '../slides/targets.ts'
import { RECORDING as TESTS }   from '../slides/tried-said.ts'
import { TRIED }                from '../slides/tried.ts'

export const FINDINGS = [
  { recording: TARGETS, rest: 0.9, slide: TARGETS_SLIDE, speaker: 'emma' },
  { recording: CASES, rest: 0.9, slide: CASEBOOK, speaker: 'kaylee' },
  { recording: TESTS, slide: TRIED, speaker: 'james' },
  { recording: PLAN, slide: NEXT, speaker: 'emma' },
  { recording: CLOSE, rest: CLOSE.total - 30.12, slide: CLOSING, speaker: 'james' }
] as const
