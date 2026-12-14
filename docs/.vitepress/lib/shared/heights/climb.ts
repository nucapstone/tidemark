import { centimeters, meters } from '../common/lengths.ts'
import * as gauges             from '../findings/gauges.ts'
import { median }              from '../findings/traces.ts'

/**
 * The layout a figure sets out at: a phone's column, a tablet's, or a
 * desktop's.
 */
export type Tier = 'mid' | 'narrow' | 'wide'

/**
 * The layout a drawing `width` pixels across sets out at.
 */
export const tierOf = (width: number): Tier => width < 530 ? 'narrow' : width < 820 ? 'mid' : 'wide'

/**
 * The value for `tier` from the three given.
 */
export const by = <T>(tier: Tier, narrow: T, mid: T, wide: T): T => tier === 'narrow' ? narrow : tier === 'mid' ? mid : wide

/**
 * A length in centimeters, signed unless `signed` is false.
 */
export const cm = (value: number, signed = true): string => centimeters(value, { signed })

/**
 * A length given in centimeters, written in meters to the centimeter.
 */
export const m = (value: number, signed = true): string => meters(value / 100, signed)

/**
 * The heights a pass takes on its climb, in centimeters: above the ellipsoid
 * in ITRF2014, the frame's step, the geoid's, the height on NAVD 88 at the
 * median of the pass's samples, and the height on NAVD 88 at 2010.0, as the
 * figure's drawing stands them.
 */
export interface Sea {
  readonly F  : number
  readonly H  : number
  readonly N  : number
  readonly S  : number
  readonly h2 : number
  readonly navd : number
}

/**
 * The climb of a pass whose heights `stands` holds, each step the difference
 * of the heights on either side of it.
 */
export const seaOf = ([ellipsoid, frame, geoid, navd, swot]: readonly number[]): Sea =>
  ({ F: frame! - ellipsoid!, H: swot!, N: geoid! - frame!, S: ellipsoid!, h2: geoid!, navd: navd! })

/**
 * The surfaces the drawing stands on one column, each a distance from the
 * top in pixels: the two ellipsoids, the fold between, the gauge's deck,
 * NAVD 88, and the water, with the foot and the length the fold leaves out in
 * centimeters.
 */
export interface Column {
  readonly bottom : number
  readonly deck   : number
  readonly foldA  : number
  readonly foldB  : number
  readonly folded : number
  readonly yD     : number
  readonly yI     : number
  readonly yN     : number
  readonly yW     : number
}

/**
 * The column of the climb `sea` at `scale` pixels to the centimeter, the
 * ellipsoids and the datum to scale above and below a fold that leaves out
 * the length between them.
 */
export function columnOf(sea: Sea, scale: number, top = 62): Column {
  const yI     = top
  const yN     = yI + sea.F * scale
  const foldA  = yN + 44
  const foldB  = foldA + 18
  const deck   = foldB + 14
  const high   = deck + 36
  const yD     = high + 250 * scale
  const yW     = Math.min(yD + 220 * scale, Math.max(high, yD - sea.h2 * scale))
  const bottom = yD + 220 * scale + 26
  const folded = -sea.S - ((foldA - yI) + (yW - foldB)) / scale
  return { bottom, deck, foldA, foldB, folded, yD, yI, yN, yW }
}

/**
 * The wavelength of the water in pixels, the distance the site's buoy water
 * rolls in one turn, so the roll loops unbroken.
 */
export const WAVELENGTH = 24

/**
 * The height of the water's surface at `x` about the level `y`.
 */
export const waveAt = (y: number) => (x: number): number => y + 2 * Math.sin(x / WAVELENGTH * 2 * Math.PI)

/**
 * Where the drawing sets its satellite, its lengths, and its gauge across a
 * drawing `SW` pixels wide on the column `c`.
 */
export interface Geo {
  readonly H  : number
  readonly SW : number
  readonly c  : Column
  readonly xc : number
  readonly xe : number
  readonly xf : number
  readonly xg : number
  readonly xh : number
  readonly xs : number
}

/**
 * The geometry of the climb `sea` in a drawing `SW` pixels wide at `tier`.
 */
export function geoOf(tier: Tier, SW: number, sea: Sea): Geo {
  const c  = columnOf(sea, by(tier, 0.3, 0.34, 0.38))
  const xc = SW * 0.3
  const xs = xc + by(tier, 40, 56, 64)
  const xf = xs + by(tier, 56, 84, 96)
  const xh = xf + by(tier, 56, 84, 96)
  const xg = Math.max(xh + 70, SW * 0.74)
  const xe = Math.min(SW, xg + 102)
  return { H: c.bottom, SW, c, xc, xe, xf, xg, xh, xs }
}

/**
 * One beat of the climb: its length's letter and hue, the change it makes, and
 * what the sea then reads and from where.
 */
export interface Beat {
  readonly change : string
  readonly from   : string
  readonly hue    : 'apricot' | 'cashmere' | 'seacaller' | 'toronto'
  readonly letter : string
  readonly name   : string
  readonly reads  : string
  readonly sub    : string
}

/**
 * The paint each beat's length takes in its hue: the fill of its heads and the
 * pen of its line.
 */
export const PENS: Readonly<Record<Beat['hue'], { dot: string, line: string }>> = {
  apricot   : { dot: 'fill-apricot-shown', line: 'pen-apricot-shown' },
  cashmere  : { dot: 'fill-cashmere-shown', line: 'pen-cashmere-shown' },
  seacaller : { dot: 'fill-seacaller-shown', line: 'pen-seacaller-shown' },
  toronto   : { dot: 'fill-toronto-shown', line: 'pen-toronto-shown' }
}

/**
 * The four beats of the climb `sea`: SWOT's height above the ellipsoid, the
 * frame's move, the geoid taken out, and the land's motion back to 2010.0.
 */
export const beatsOf = (sea: Sea): readonly Beat[] => [
  { change: m(sea.S), from: 'from ITRF2014’s ellipsoid', hue: 'toronto', letter: 'h', name: 'SWOT measures', reads: m(sea.S), sub: 'E' },
  { change: `+${m(sea.F, false)}`, from: 'from NAD83(2011)’s ellipsoid', hue: 'seacaller', letter: 'Δ', name: 'The frame moves', reads: m(sea.S + sea.F), sub: '' },
  { change: `+${m(sea.N, false)}`, from: 'on NAVD 88, as SWOT flew', hue: 'cashmere', letter: '−N', name: 'GEOID18 comes out', reads: cm(sea.navd), sub: '' },
  { change: cm(sea.H - sea.navd), from: 'on NAVD 88 at 2010.0', hue: 'apricot', letter: 'h', name: 'Back to 2010.0', reads: cm(sea.H), sub: '' }
]

/**
 * The level the zero mark stands at on beat `beat`: the ellipsoid the beat's
 * height is read from, then NAVD 88.
 */
export const zeroAt = (c: Column, beat: number): number => [c.yI, c.yN, c.yD, c.yD][beat]!

/**
 * One gauge's steps, each the median over the passes the screen keeps there,
 * in centimeters.
 */
export interface Usual {
  readonly ellipsoid : number
  readonly frame     : number
  readonly geoid     : number
  readonly land      : number
  readonly name      : string
  readonly navd      : number
  readonly passes    : number
}

/**
 * Every gauge holding a pass, with its median steps.
 */
export const USUAL: readonly Usual[] = gauges.TRACED.map(one => {
  const kept = one.passes.filter(trace => !trace.screened)
  const of   = (key: 'ellipsoid' | 'frame' | 'geoid' | 'height' | 'land'): number => median(kept.map(trace => trace[key]))
  return {
    ellipsoid : of('ellipsoid'),
    frame     : of('frame'),
    geoid     : of('geoid'),
    land      : of('land'),
    name      : one.name,
    navd      : of('height'),
    passes    : kept.length
  }
})
