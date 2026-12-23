/**
 * The lab’s advice, the passes, the residual and its yardstick.
 */
import { RECORDING as SWATHS } from '../slides/data-said.ts'
import { RECORDING as LAB } from '../slides/feedback-said.ts'
import { RECORDING as PASS } from '../slides/residual-said.ts'
import { RECORDING as ANCHORS } from '../slides/yardstick-said.ts'

export const METHOD = [
  {
    beats: ["The lab's advice", 'The pier and the Kennebec', 'November', 'The gauge that comes back'],
    name: 'What the lab told us',
    recording: LAB,
    speaker: 'james'
  },
  {
    beats: ['The mesh', 'The gap', 'The record', 'The sources'],
    name: 'Where SWOT sees Maine',
    recording: SWATHS,
    rest: 0.9,
    speaker: 'kaylee'
  },
  {
    beats: ['The pass', 'The median', 'The datum chain', 'The residual', 'The record'],
    name: 'From a pass to one residual',
    recording: PASS,
    rest: 0.9,
    speaker: 'kaylee'
  },
  {
    beats: ['The anchors', 'The median', 'The band', 'The yardstick'],
    name: 'A small, steady offset',
    recording: ANCHORS,
    rest: 0.9,
    speaker: 'james'
  }
] as const
