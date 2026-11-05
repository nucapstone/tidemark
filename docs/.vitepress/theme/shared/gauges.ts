import { type Named, drawn } from '@tidemark/kit/chrome'

import { of }      from '../../lib/shared/drawing/paint.ts'
import * as coast  from '../../lib/shared/gauges/map/coast.ts'
import * as gauges from '../../lib/shared/gauges/map/stations.ts'

/**
 * Each mark the catalog's gauges take, as the gauge map draws it and names it,
 * in the hue of its kind, which its row's focus ring and its name take.
 */
export const gaugeMarks = (): Named[] => gauges.KEY.map(one => {
  const hued = gauges.huedOf(gauges.toneOf(one.mark))
  return { hue: of(gauges.toneOf(one.mark)), ink: hued['--tm-hue'], mark: drawn(coast.keyMark(one.mark)), name: one.name, word: hued['--tm-hue-text'] }
})
