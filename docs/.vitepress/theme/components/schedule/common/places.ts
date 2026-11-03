import type { Offering } from '@tidemark/kit/controls'

import * as coast    from '../../../../lib/shared/gauges/map/coast.ts'
import * as gauges   from '../../../../lib/shared/gauges/map/stations.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'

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
    hue    : toneOf(place)['--tm-hue'],
    key    : place.station,
    label  : place.name,
    mark   : coast.keyMark(place.kind),
    title  : place.title
  }))
}))

/**
 * The custom properties that tint a place's chip and rows in the hue of its
 * kind.
 */
export const toneOf = (place: schedule.Place): ReturnType<typeof gauges.huedOf> => gauges.huedOf(gauges.toneOf(place.kind))
