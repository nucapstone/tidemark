import { CHAIN, type Chain, PLATE } from '../drawing/schemas.ts'

/**
 * How many passes the cadence under the survey lays along the satellite's
 * lane, and how many of them a phone keeps.
 */
export interface Cadence {
  kept   : number
  passes : number
}

export const CADENCE: Cadence = { kept: 4, passes: 9 }
/**
 * The chain at a gauge whose vertical reference an agency has already
 * established, where all three lengths are measured, drawn at the gauge alone
 * with no ladder beside it.
 */
export const ANCHORED: Chain = {
  ...PLATE,
  apart   : 42,
  column  : 294,
  datum   : 170,
  deck    : 34,
  height  : 186,
  ladder  : [],
  lengths : { d: true, h: true, z: true },
  letter  : 18,
  sensor  : 236,
  shore   : 0,
  swell   : CHAIN.swell,
  water   : 104,
  width   : 400
}
/**
 * The same gauge where a survey has established the sensor's height, drawn with
 * the band that survey is designed to hold it inside.
 */
export const SURVEYED: Chain = { ...ANCHORED, band: { height: 14, width: 40 }, lengths: { z: true } }
