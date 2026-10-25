import { measurementChain } from '../drawing/drawings.ts'
import { embedded }         from '../drawing/paint.ts'
import { faceOf }           from '../drawing/schemas.ts'
import { scoped }           from '../drawing/svg.ts'
import * as network         from './schemas.ts'

/**
 * One of the two ways of establishing the sensor's elevation, by its name.
 */
export type WayName = keyof typeof network.WAYS

/**
 * Where the sensor's face stands down the chain the switch draws.
 */
export const FACE = faceOf(network.ORBITED.deck)
/**
 * Each place from 0% to 100% in tenths, written once, so a frame setting a
 * grip's or a bar's place writes a string that already exists.
 */
const PERCENT: readonly string[] = Array.from({ length: 1001 }, (_, index) => `${index / 10}%`)
/**
 * The ways in the order the switch sets them.
 */
export const WAY_NAMES = Object.keys(network.WAYS) as WayName[]
/**
 * The water's highest and lowest stand, its clearance from the sensor's face
 * and from the datum.
 */
export const HIGH = FACE + network.WATER.clear
export const LOW  = network.ORBITED.datum - network.WATER.clear

/**
 * The page's own measurement drawing for one way with its water at `water`,
 * scoped so its ids stay its own.
 */
export const drawnAt = (water: number, way: WayName, scope: string): string => {
  const { known, orbit } = network.WAYS[way]
  const chain            = {
    ...network.ORBITED,
    band    : orbit ? undefined : network.SURVEYED.band,
    lengths : known,
    orbit   : orbit ? network.ORBITED.orbit : undefined,
    water   : water
  }
  return scoped(embedded(measurementChain(chain), ''), scope)
}

/**
 * A share from 0 to 1 as the place a frame writes.
 */
export const percentOf = (share: number): string =>
  PERCENT[Math.max(0, Math.min(1000, Math.round(share * 1000)))]!

/**
 * The share of the way from the datum up to the sensor's face that water at
 * `water` stands at, from 0 to 1.
 */
export const shareAt = (water: number): number =>
  (network.ORBITED.datum - water) / (network.ORBITED.datum - FACE)

/**
 * The water standing `percent` of the way from the datum up to the face.
 */
export const waterAt = (percent: number): number =>
  network.ORBITED.datum - percent / 100 * (network.ORBITED.datum - FACE)
