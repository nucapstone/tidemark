/**
 * The targets, the missed gauges, the tests and the next steps.
 */
import { RECORDING as CASES } from '../slides/casebook-said.ts'
import { RECORDING as CLOSE, VOICE_END } from '../slides/closing-said.ts'
import { RECORDING as PLAN } from '../slides/next-said.ts'
import { RECORDING as TARGETS } from '../slides/targets-said.ts'
import { RECORDING as TESTS } from '../slides/tried-said.ts'

export const FINDINGS = [
  {
    beats: ['The seventeen', 'The ten', 'The eight', 'The nine', 'The four'],
    name: '8 of 17 targets within 5 cm',
    recording: TARGETS,
    rest: 0.9,
    speaker: 'emma'
  },
  {
    beats: [
      'The casebook',
      'Stonington and Jordan’s Pier',
      'Jonesport',
      'Lindsey Brook',
      'SWOT’s processing',
      'Stonington again'
    ],
    name: 'The big misses are the gauges',
    recording: CASES,
    rest: 0.29,
    speaker: 'kaylee'
  },
  {
    beats: ['Shrinking the error', 'Four held, sixteen failed', 'Seven still open', 'The floor', 'The close'],
    name: 'What didn’t work, and why',
    recording: TESTS,
    rest: 0.32,
    speaker: 'james'
  },
  {
    beats: ['One gauge', 'The network fit', 'Testing the fit', 'The Kennebec'],
    name: 'Where this goes next',
    recording: PLAN,
    rest: 0.33,
    speaker: 'emma'
  },
  {
    beats: ['Eight of seventeen', 'The site', 'Thank you'],
    name: 'Closing',
    recording: CLOSE,
    rest: CLOSE.total - VOICE_END,
    speaker: 'james'
  }
] as const
