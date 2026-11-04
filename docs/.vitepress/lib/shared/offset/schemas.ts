import stations from '../../rendered/stations.json' with { type: 'json' }

/**
 * One gauge's row of the station catalog, as `docs:render` writes it.
 */
type Row = (typeof stations)[number]

/**
 * One estimate of where a datum stands on NAVD 88: the datum's height above
 * NAVD 88 in meters, beside its uncertainty as a standard deviation.
 */
export interface Estimate {
  meters : number
  sigma  : number
}

/**
 * Writes `height` in meters to the three places the catalog keeps a height
 * to, with the minus sign a reader sets.
 */
export const meters = (height: number): string => `${signed(height)} m`

/**
 * Writes `height` to three places, with the minus sign a reader sets rather
 * than a hyphen.
 */
export const signed = (height: number): string => height.toFixed(3).replace('-', '−')

/**
 * The gauge whose datum the catalog measures onto NAVD 88 from a bench mark:
 * the mark's PID, the gauge's name, the epoch its tidal datums average over,
 * the offset the mark gives, and VDatum's offset where VDatum reaches the
 * gauge.
 */
export class Tie {
  readonly epoch  : string
  readonly mark   : string
  readonly name   : string
  readonly offset : Estimate
  readonly vdatum : Estimate | null

  constructor(row: Row) {
    this.epoch  = row.datum_epoch!.replace('-', '–')
    this.mark   = row.navd88_offset_mark!
    this.name   = row.name
    this.offset = { meters: row.navd88_offset_m!, sigma: row.navd88_offset_uncertainty_m! }
    this.vdatum = row.vdatum_offset_m === null
      ? null
      : { meters: row.vdatum_offset_m, sigma: row.vdatum_uncertainty_m! }
  }

  /**
   * The offset less VDatum's, where VDatum reaches the gauge.
   */
  get less(): number | null {
    return this.vdatum && this.offset.meters - this.vdatum.meters
  }
}

/**
 * The first gauge the catalog measures an offset for from a bench mark.
 */
export const MARKED = new Tie(stations.find(row => row.navd88_offset_route === 'mark')!)
