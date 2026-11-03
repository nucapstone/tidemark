import * as svg from '@tidemark/kit/drawing'

import type { Lighting }  from '../cycle/frame.ts'
import type { Named }     from '../cycle/plate.ts'
import { masked, partOf } from './aloft.ts'
import { Unrolled }       from './unrolled.ts'

/**
 * A take whose craft unrolls each pass's two half swaths as `Unrolled` does,
 * lit over the water alone through a mask that lays the land over them, so
 * the coast stays crisp and each half swath reads as the sea the satellite
 * measures, along one hairline at its outer edge over the water.
 */
export class Watered extends Unrolled {
  swaths(lighting: Lighting, names: Named): string {
    const passes = this.unrolled(lighting, names)
    if (passes.length === 0) return ''
    const rims = passes.map(({ flight, from, ground, rise, share, to }) => this.passed(flight, share ** 2, [
      svg.el('path', {
        class  : 'tm-cycle-rim',
        d      : ground.rims(from, to).map(rim => svg.trail(rim)).join(' '),
        stroke : rise?.paint ?? 'currentColor'
      })
    ]))
    return this.painted([
      svg.el('defs', {}, [masked(lighting, partOf(names, 'sea'), bounds => [
        svg.el('rect', { ...bounds, fill: '#fff' }),
        svg.el('use', { fill: '#000', href: `#${names.shore}` })
      ])]),
      svg.el('g', { mask: `url(#${partOf(names, 'sea')})` }, [...this.light(passes), ...rims])
    ])
  }
}
