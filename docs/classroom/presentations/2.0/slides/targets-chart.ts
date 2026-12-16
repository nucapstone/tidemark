/**
 * Slide 9's chart: the axes, the two bands, and the marks of the targets,
 * which the far four reach from their sites on the map.
 */
import type { Scene }                    from '../../beats/scene.ts'
import { run }                           from './timeline.ts'
import { axes }                          from './targets-axes.ts'
import { bands }                         from './targets-bands.ts'
import { type Target, view, widen }      from './targets-data.ts'
import { points }                        from './targets-points.ts'
import { SAID }                          from './targets-said.ts'

/**
 * The chart in a group of its own, and a painter of it at `now`.
 */
export function chart(sc: Scene, sites: ReadonlyMap<Target, readonly [number, number]>) {
  const group = sc.g()
  const axis  = axes(sc, group)
  const band  = bands(sc, group)
  const marks = points(sc, group, sites)
  return {
    paint(now: number): void {
      const z = widen(now, SAID.four - 0.1)
      const v = view(z)
      axis.paint(now, v, z, run(now, SAID.off - 0.2, 0.6))
      band.paint(now, v, z)
      marks.paint(now, v)
    }
  }
}
