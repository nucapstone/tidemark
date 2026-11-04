import { READING }        from './rungs.ts'
import { MARKED, meters } from './schemas.ts'

/**
 * Writes how far `height` stands from NAVD 88 and on which side, as a reader
 * says it.
 */
const sits = (height: number): string => `${meters(Math.abs(height))} ${height < 0 ? 'below' : 'above'}`

/**
 * The gauge the drawing carries a reading at: the epoch its tidal datums
 * average over, its offset less VDatum's, the bench mark the offset is
 * measured from, its name, its offset, and VDatum's.
 */
const { epoch, less, mark, name, offset, vdatum } = MARKED
/**
 * The part whose press plays the drawing again, beside the sentence saying so.
 */
export const REPLAY = {
  key  : 'reading',
  says : 'Press the reading to watch it carried onto NAVD 88 again.'
} as const
/**
 * The sentence the drawing leads with, naming both datums and what the offset
 * does to every reading the gauge takes.
 */
export const LEAD = `${name}’s tide gauge counts from a low-water line ${sits(offset.meters)} `
                  + 'the land survey’s national zero, NAVD 88, so every reading it takes reads '
                  + `${meters(Math.abs(offset.meters))} ${offset.meters < 0 ? 'lower' : 'higher'} on NAVD 88.`
/**
 * The parts a reader points at, under the key the drawing marks each with,
 * each saying in plain words what it draws, the two datums first, each saying
 * what it is and who sets it.
 */
export const PARTS = [
  {
    key  : 'navd',
    says : 'NAVD 88, the North American Vertical Datum of 1988, is the zero the National Geodetic Survey '
         + 'keeps for heights on land, fixed by leveling between its survey marks, and every comparison here '
         + 'reads on it.'
  },
  {
    key  : 'tidal',
    says : `Mean lower low water is the mean of each tidal day’s lower low water at ${name} over ${epoch}, `
         + 'which NOAA CO-OPS computes for the station, and the zero its tide gauge counts each reading from.'
  },
  {
    key  : 'mark',
    says : `Bench mark ${mark} carries one height measured from each zero, on NAVD 88 on its NGS `
         + 'datasheet and above the low-water line on the tide station’s bench mark sheet.'
  },
  {
    key  : 'offset',
    says : 'The mark’s two heights differ by the gap between the zeros, which puts the low-water line '
         + `${sits(offset.meters)} NAVD 88, give or take ${meters(offset.sigma)}.`
  },
  {
    key  : 'vdatum',
    says : `NOAA’s VDatum model puts the low-water line at ${meters(vdatum!.meters)} on NAVD 88, `
         + `give or take ${meters(vdatum!.sigma)}, which is ${meters(Math.abs(less!))} from where the mark `
         + 'puts it.'
  },
  {
    key  : 'reading',
    says : `Where the gauge reads ${meters(READING)} above the low-water line, adding the offset of `
         + `${meters(offset.meters)} puts the same water at ${meters(READING + offset.meters)} on NAVD 88.`
  }
]
/**
 * The lines each datum reveals while a reader holds it, saying what it is and
 * who sets it, under the datum's key.
 */
export const REVEALS: Readonly<Record<'navd' | 'tidal', readonly string[]>> = {
  navd  : ['Fixed on land by leveling, and kept', 'by the National Geodetic Survey'],
  tidal : [
    'The mean of each tidal day’s lower low water',
    `over ${epoch}, computed by NOAA CO-OPS`
  ]
}
