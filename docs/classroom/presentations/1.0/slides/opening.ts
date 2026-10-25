/**
 * Slide 1, the opening: the opening's map at every edge of the frame with pass
 * 313 flying over it, settled into the ground toward the frame's edges, the
 * title on its horizon, and the team.
 */
import authors from '../../../../.vitepress/lib/rendered/authors.json' with { type: 'json' }

import { type Point }        from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { TAGLINE }           from '../../../../.vitepress/lib/shared/site/constants.ts'
import type { Scene, Slide } from '../../beats/scene.ts'
import * as schemas          from '../../stage/schemas.ts'
import { ramp }              from '../../stage/svg.ts'
import { backed }            from '../../stage/type.ts'
import * as ground           from './ground.ts'

/**
 * How the opening's ground is laid over its map: from nothing around `focus`
 * out to `edge` at `reach`, and `sky` above the horizon at `horizon`.
 */
interface Settling {
  edge    : number
  focus   : Point
  horizon : number
  reach   : number
  sky     : number
}

/**
 * The credit the opening sets under the team.
 */
const CREDIT = 'With Dr. Hannah Baranes, Gulf of Maine Research Institute'

/**
 * The ground drawn over the map toward the frame's edges and over the sky
 * above the title's horizon, and a clearing under the speaker's corner, so the
 * map is at its strongest where the talk points and every word stands clear.
 */
function settle(sc: Scene, settling: Settling): SVGGElement {
  const defs = sc.defs
  const id   = sc.id('settle')
  ramp('radialGradient', {
    cx : settling.focus[0],
    cy : settling.focus[1],
    id : `${id}r`,
    r  : settling.reach
  }, [[0, 0], [0.5, 0], [1, settling.edge]], defs)
  ramp('linearGradient', {
    id : `${id}s`,
    x1 : 0,
    x2 : 0,
    y1 : settling.horizon - 70,
    y2 : settling.horizon + 40
  }, [[0, settling.sky], [1, 0]], defs)
  ramp('radialGradient', {
    cx : schemas.SPOT.cx,
    cy : schemas.SPOT.cy,
    id : `${id}c`,
    r  : 330
  }, [[0, 0.82], [0.55, 0.6], [1, 0]], defs)
  const group = sc.g({ class: 'tk-settle' })
  sc.el('rect', { fill: `url(#${id}r)`, height: schemas.H, width: schemas.W }, group)
  sc.el('rect', { fill: `url(#${id}s)`, height: settling.horizon + 40, width: schemas.W }, group)
  sc.el('rect', { fill: `url(#${id}c)`, height: schemas.H, width: schemas.W }, group)
  return group
}

/**
 * Slide 1, the opening, in its three beats: the coast, a pass, and the team.
 */
export const OPENING: Slide = {
  beats : ['The coast', 'A pass', 'The team'],
  cls   : 'tk-opening',
  name  : 'Opening',

  draw(sc) {
    ground.terrainMap(sc, 0.78, 'tk-terrain-steps')
    settle(sc, { edge: 0.45, focus: [1060, 600], horizon: 230, reach: 1150, sky: 0.3 })
    const words = sc.g()
    sc.el('path', { class: 'tk-horizon', d: ground.lens(0, schemas.W, 230) }, words)
    ground.titleMark(80, 228, 860, words)
    sc.text(80, 312, TAGLINE, 'tk-lede tk-tagline text-cashmere-text', {}, words)
    const team = sc.g({}, words)
    sc.text(80, 400, authors.map(author => author.name).join('  ·  '), 'tk-small tk-smallcaps', {}, team)
    sc.text(80, 440, CREDIT, 'tk-small tk-credit', {}, team)
    sc.at(2, team, 'rise')
    backed([team], [18, 12])
  }
}
