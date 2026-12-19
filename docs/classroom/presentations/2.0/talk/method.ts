/**
 * The lab’s advice, the passes, the residual and its yardstick.
 */
import { RECORDING as SWATHS }  from '../slides/data-said.ts'
import { DATA }                 from '../slides/data.ts'
import { RECORDING as LAB }     from '../slides/feedback-said.ts'
import { FEEDBACK }             from '../slides/feedback.ts'
import { RECORDING as PASS }    from '../slides/residual-said.ts'
import { RESIDUAL }             from '../slides/residual.ts'
import { RECORDING as ANCHORS } from '../slides/yardstick-said.ts'
import { YARDSTICK }            from '../slides/yardstick.ts'

export const METHOD = [
  { recording: LAB, slide: FEEDBACK, speaker: 'james' },
  { recording: SWATHS, rest: 0.9, slide: DATA, speaker: 'kaylee' },
  { recording: PASS, rest: 0.9, slide: RESIDUAL, speaker: 'kaylee' },
  { recording: ANCHORS, rest: 0.9, slide: YARDSTICK, speaker: 'james' }
] as const
