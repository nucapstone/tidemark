/**
 * The gap slide 5 lights: the pass whose track runs nearest the Kennebec, and
 * that pass measured across its half swaths with the gap at nadir between
 * them.
 */
import { PASSES }     from '../../../../.vitepress/lib/shared/schedule/schedule.ts'
import { trail }      from '../../../../.vitepress/lib/shared/svg.ts'
import type { Scene } from '../../beats/scene.ts'
import * as gauges    from '../../stage/gauges.ts'
import * as site      from '../../stage/site.ts'
import { bearing }    from '../../stage/svg.ts'

/**
 * The USGS gauge at Hallowell on the Kennebec, which the gap's pass is
 * chosen and measured by.
 */
const HALLOWELL = gauges.BY_STATION.get('USGS_tide_Hallowell_ME')!

/**
 * The pass whose track runs nearest the Kennebec, whose gap under its track
 * leaves the river's gauges unseen.
 */
export function gapPass(ch: site.Plated): number {
  const [hx, hy] = ch.local(HALLOWELL)
  let best       = { d: Infinity, number: 0 }
  for (const number of PASSES.keys()) {
    const [[ax, ay], [bx, by]] = site.endsOf(ch, number)
    const cross = (by - ay) * hx - (bx - ax) * hy + bx * ay - by * ax
    const d     = Math.abs(cross) / Math.hypot(bx - ax, by - ay)
    if (d < best.d) best = { d, number }
  }
  return best.number
}

/**
 * The pass the gap's beat lights, measured offshore along its own track,
 * where the water is open and no gauge crowds the words: how far each half
 * swath reaches, and the gap at nadir between them.
 */
export function measured(sc: Scene, ch: site.Plated, number: number): void {
  const [[ax, ay], [bx, by]] = site.endsOf(ch, number)
  const [hx, hy] = ch.local(HALLOWELL)
  const length   = Math.hypot(bx - ax, by - ay)
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length]
  const t        = (hx - ax) * ux + (hy - ay) * uy + 350
  const k        = site.kilometer(ch.fit, HALLOWELL)
  const P        = (km: number): [number, number] =>
    [ch.box[0] + ax + ux * t - uy * km * k, ch.box[1] + ay + uy * t + ux * km * k]
  const measure = sc.g()
  const tickAt  = (km: number, half: number): string => {
    const [x, y] = P(km)
    return trail([[x - ux * half, y - uy * half], [x + ux * half, y + uy * half]])
  }
  const { inner, outer } = site.SWATH_KM
  sc.el('path', {
    class : 'tk-dim',
    d     : `${trail([P(inner), P(outer)])}${tickAt(inner, 10)}${tickAt(outer, 10)}`
  }, measure)
  sc.el('path', {
    class : 'tk-dim tk-dim-gap',
    d     : `${trail([P(-inner), P(inner)])}${tickAt(-inner, 14)}${tickAt(inner, 14)}`
  }, measure)
  // Each measure is named along its own line, the reach on the track's upstream side and the gap on its
  // downstream one.
  const turn    = bearing(ux, uy)
  const upright = turn > 90 ? turn - 180 : turn < -90 ? turn + 180 : turn
  const along   = (km: number, side: number, words: string, cls: string): void => {
    const [x, y] = P(km)
    const place  = `translate(${(x + ux * side).toFixed(1)} ${(y + uy * side).toFixed(1)}) `
                 + `rotate(${upright.toFixed(1)}) translate(0 6)`
    sc.text(0, 0, words, cls, { transform: place }, measure)
  }
  along(outer - 7, -30, `${inner} to ${outer} km`, 'tk-label tk-mid tk-on-chart')
  along(0, 34, `${2 * inner} km gap`, 'tk-label tk-mid tk-on-chart tk-is-gold')
  sc.at(2, measure)
}
