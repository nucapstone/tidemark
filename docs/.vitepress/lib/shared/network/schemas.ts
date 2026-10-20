import type { Length }               from '../drawing/paint.ts'
import { CHAIN, type Chain, PLATE } from '../drawing/schemas.ts'

/**
 * How many passes the cadence under the survey lays along the satellite's
 * lane, and how many of them a phone keeps.
 */
export interface Cadence {
  kept   : number
  passes : number
}

/**
 * How the water in the switch's drawing moves, meaning how far it keeps clear
 * of the sensor's face and of the datum, in the drawing's own units, how far a
 * key moves it, as a share of the way from the datum to the face in percent,
 * and how quickly it eases toward where a reader sends it, as the seconds its
 * remaining distance takes to fall by a factor of e.
 */
export interface Water {
  clear  : number
  smooth : number
  step   : number
}

/**
 * One way of establishing the sensor's elevation, as the switch over the
 * measurement chain names it, meaning what it does to which length, its own
 * name, the lengths it leaves measured, whether the satellite stands over the
 * gauge, and the caption beneath the drawing.
 */
export interface Way {
  caption : string
  does    : string
  known   : Readonly<Record<Length, boolean>>
  letter  : Length
  orbit   : boolean
  title   : string
}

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
export const CADENCE: Cadence = { kept: 4, passes: 9 }
export const WATER: Water     = { clear: 18, smooth: 0.075, step: 2 }
/**
 * The two ways of establishing the sensor's elevation, a survey crew fixing
 * `z` and a SWOT pass reading `h`, in the order the switch sets them.
 */
export const WAYS = {
  crew: {
    caption : 'The band around the sensor is the five centimeters a survey is designed to hold its height inside.',
    does    : 'Fixes',
    known   : { d: true, h: false, z: true },
    letter  : 'z',
    orbit   : false,
    title   : 'A survey crew'
  },
  pass: {
    caption : 'The satellite reads h from orbit and the gauge reads d, so z, dashed, is what the two add up to.',
    does    : 'Reads',
    known   : { d: true, h: true, z: false },
    letter  : 'h',
    orbit   : true,
    title   : 'A SWOT pass'
  }
} as const satisfies Readonly<Record<string, Way>>
/**
 * The anchored chain with the satellite over its deck, which the switch
 * draws, where `h` and `d` are measured and `z` follows from them.
 */
export const ORBITED: Chain  = { ...ANCHORED, lengths: { d: true, h: true, z: false }, orbit: [120, 14] }
/**
 * The same gauge where a survey has established the sensor's height, drawn with
 * the band that survey is designed to hold it inside.
 */
export const SURVEYED: Chain = { ...ANCHORED, band: { height: 14, width: 40 }, lengths: { z: true } }
