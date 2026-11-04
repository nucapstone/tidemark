import { craft }               from '../../drawing/marks.ts'
import * as svg                from '@tidemark/kit/drawing'
import { PALETTE }             from '../../identity/palette.ts'
import { mix, stop }           from '../../preview/elements.ts'
import { PREVIEW }             from '../../preview/schemas.ts'
import { type Column, WIDTH }  from './column.ts'
import { globe }               from './globe.ts'
import { NIGHT, SINK }         from './ink.ts'
import { type Context, inked } from './kit.ts'

const { height: H, width: W } = PREVIEW
/**
 * How far the craft's arrays reach either side of its middle at the size the
 * site's scenes draw it, their outer corners 56 out and turned 12 degrees.
 */
const ARRAYS = 60.7

/**
 * The scene every card stands its drawing in: behind the drawing, the night
 * under its faint ruling and the Earth at dawn beginning clear of the
 * drawing's box, and in front of it the satellite over the column's middle,
 * its arrays as wide as the column, as the site's scenes draw it.
 */
export function scene(context: Context, column: Column): { back: string[], front: string } {
  const { id }        = context
  const [x, , w]      = column.box
  const at: svg.Point = [column.middle, 128]
  const earth         = globe(context, at, x + w)
  return {
    back: [
      svg.el('defs', {}, [
        svg.el('linearGradient', { id: id('backdrop'), x1: 0, x2: 0, y1: 0, y2: 1 }, [stop(0, NIGHT), stop(1, mix(SINK, NIGHT, 0.5))]),
        ...earth.defs
      ]),
      svg.el('rect', { fill: `url(#${id('backdrop')})`, height: H, width: W }),
      svg.el('path', {
        'd'              : svg.range(60, W, 60).map(across => svg.plumb(across, 0, H)).join(' ')
                           + svg.range(45, H, 60).map(down => svg.level(down, 0, W)).join(' '),
        'stroke'         : PALETTE['toronto-pale'],
        'stroke-opacity' : 0.035
      }),
      ...earth.marks
    ],
    front: inked(context, [svg.el('g', { transform: `translate(${svg.xy(at)}) scale(${svg.fixed(WIDTH / 2 / ARRAYS, 3)})` },
      [craft([0, 0])])], { ground: SINK, ink: mix(PALETTE.cashmere, SINK, 0.5) })
  }
}
