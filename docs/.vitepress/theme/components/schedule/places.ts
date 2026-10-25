import * as coast         from '../../../lib/shared/gauges/map/coast.ts'
import * as gauges        from '../../../lib/shared/gauges/map/stations.ts'
import * as schedule      from '../../../lib/shared/schedule/schedule.ts'
import type { Offering }  from '../../controls/menu.ts'

/**
 * The places a schedule widget's menu offers, gathered under how many passes
 * cover them, each named whole in its row and split into its title and its
 * town on the chip.
 *
 * Args:
 *   covered: Whether to leave out every place no pass covers.
 */
export const offered = (covered = false): Offering[] => schedule.gathered(covered).map(group => ({
  label   : group.label,
  options : group.places.map(place => ({
    detail : place.locality ?? undefined,
    key    : place.station,
    label  : place.name,
    mark   : coast.keyMark(place.kind),
    title  : place.title,
    tone   : toneOf(place)
  }))
}))

/**
 * The class that tints a place's chip and rows in the hue of its kind.
 */
export const toneOf = (place: schedule.Place): string => `tm-gauge-${gauges.toneOf(place.kind)}`
