/**
 * Slide 2, who reads Maine's tide: the camera rides a tide record east, the
 * talk's figures standing on one rail over it, from the two gauges it rides and
 * the forecast points, through the price of a station and of the lab's gauges,
 * to the January 2024 storm and the sensor height every gauge waits on. The
 * whole drawing is a function of the second of the take, each part on its word.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { fx } from './motion.ts'
import { CUE, TAKE, spoken } from './readers-motion.ts'
import * as rail from './readers-rail.ts'
import * as record from './readers-record.ts'

/**
 * Slide 2 in its four beats: the forecast points, the stations' cost, the
 * lab's gauges at the storm, and the survey every gauge waits on.
 */
export const READERS: Slide = {
  beats: ['The forecast', 'The cost', "The lab's gauges", 'The survey'],
  cls: 'tk-readers',
  name: "Who reads Maine's tide",

  draw(sc) {
    const water = record.water(sc)
    const world = sc.g()
    const opening = rail.opening(sc)
    // Each block is placed where the camera shows it as its word lands.
    const forecast = rail.forecast(sc, world, record.camera(CUE.sixteen) + 596.25)
    const buoys = record.buoys(sc, world, forecast.part.x)
    const costs = rail.costs(sc, world, record.camera(CUE.price) + 698.6)
    const traces = record.traces(sc, world)
    const storm = record.storm(sc, world)
    const closing = rail.closing(sc)
    heading(sc, 'WHY IT MATTERS', 'Who reads Maine’s tide')
    const faded = [forecast.part, ...costs.parts, storm.part]

    sc.tick(s => {
      const beat = Math.max(s.beat, 0)
      const from = TAKE.starts[beat]!
      const length = (TAKE.starts[beat + 1] ?? TAKE.total + 0.9) - from
      const t = from + length * s.p(beat, length, 0, clamp)
      const sec = spoken(s.seconds() || t)
      const at = record.camera(t)
      world.setAttribute('transform', `translate(${fx(-at)} 0)`)
      water(at, sec)
      opening(t)
      forecast.paint(t)
      buoys(t, sec)
      costs.paint(t)
      traces(t, sec, at)
      storm.paint(t)
      closing(t)
      rail.fadeAtEdge(faded, at)
    })
  }
}
