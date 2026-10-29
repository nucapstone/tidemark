import { type Named, drawn } from '@tidemark/kit/chrome'

import { of }      from '../../lib/shared/drawing/paint.ts'
import * as coast  from '../../lib/shared/gauges/map/coast.ts'
import * as gauges from '../../lib/shared/gauges/map/stations.ts'

/**
 * Each mark the catalog's gauges take, as the gauge map draws it and names it,
 * in the hue of its kind.
 */
export const gaugeMarks = (): Named[] => gauges.KEY.map(one => ({
  hue  : of(gauges.toneOf(one.mark)),
  mark : drawn(coast.keyMark(one.mark)),
  name : one.name
}))
