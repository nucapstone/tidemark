/**
 * The ground and the title the opening and the closing share: the opening's
 * map at every edge of the frame, its land and sea tinted in steps of one blue
 * read off a GMRT grid, lighter for each step the land climbs and darker for
 * each step the sea deepens, so the shore is where the two runs of steps meet,
 * with pass 313 flying over it, and the site's title on a fine horizon.
 */
import * as svg from '@tidemark/kit/drawing'

import measured       from '../../../../.vitepress/lib/rendered/title.json' with { type: 'json' }
import { SOUNDINGS }  from '../../../../.vitepress/lib/shared/front/aloft/terrain.ts'
import { ringsOf }    from '../../../../.vitepress/lib/shared/reel/terrain.ts'
import terrain        from '../../../../.vitepress/lib/shared/terrain/grid.json' with { type: 'json' }
import type { Scene } from '../../beats/scene.ts'
import { TITLE }      from '../../stage/defs.ts'
import * as gauges    from '../../stage/gauges.ts'
import { H, W }       from '../../stage/schemas.ts'
import * as site      from '../../stage/site.ts'

/**
 * The terrain's steps of depth and height and its contour lines, the sea's
 * into `depth` and the land's into `height`, each traced onto the plate by
 * `traced` and each level arriving outward from the shore on the slide's first
 * beat, every index line marked.
 */
function levels(
  sc     : Scene,
  traced : (flat: readonly number[], close?: boolean) => string,
  depth  : SVGGElement,
  height : SVGGElement
): void {
  const arrive = (made: SVGElement, order: number): void => {
    made.style.transitionDelay = `${order * 110}ms`
    sc.at(0, made)
  }
  const runs = [[SOUNDINGS.sea, depth, 'deep'], [SOUNDINGS.land, height, 'rise']] as const
  for (const [steps, parent, kind] of runs) {
    steps.forEach((step, index) => {
      arrive(sc.el('path', {
        'class'     : `tk-step tk-${kind}-${index}`,
        'd'         : ringsOf(step).map(ring => traced(ring, true)).join(''),
        'fill-rule' : 'evenodd'
      }, parent), index)
    })
  }
  for (const [lines, parent] of [[terrain.sea, depth], [terrain.land, height]] as const) {
    const sorted = [...new Set(lines.map(([level]) => level as number))]
      .toSorted((one, other) => Math.abs(one) - Math.abs(other))
    sorted.forEach((level, index) => {
      const d = lines
        .filter(([at]) => at === level)
        .map(([, flat]) => traced(flat as number[]))
        .join('')
      const indexed = level % 500 === 0 || level === -100 || level === -200
      arrive(sc.el('path', { class: indexed ? 'tk-contour tk-index' : 'tk-contour', d }, parent), index)
    })
  }
}

/**
 * The local units of a coast drawn `scale` of its size about the frame's lower
 * right corner, for a point on the stage.
 */
const localOf = (scale: number, [x, y]: svg.Point): svg.Point => [W - (W - x) / scale, H - (H - y) / scale]

/**
 * The coast, pass 313's swath and craft, and the gauges as the opening draws
 * them, each gauge the pass covers blooming into its ring as the craft's front
 * crosses it, rather than appearing at once.
 */
function openingWater(sc: Scene): site.Plated {
  const ch    = site.plate(sc, [0, 0, W, H], 90)
  const fly   = site.sweep(sc, ch, 313, site.halves(sc, ch, 313), 0.6)
  const rings = gauges.ACTIVE.flatMap(gauge => {
    const at = ch.P(gauge)
    gauges.gaugeDot(at, gauge, ch.top, 7)
    if (!gauge.numbers.includes(313)) return []
    const ring = site.ringOf(at, 7, 0, ch.top)
    ring.classList.add('tk-bloom')
    return [{ along: site.along(ch, 313, gauge), ring }]
  })
  sc.tick(s => {
    const progress = s.p(1, 4.2, 0.2, svg.clamp)
    fly(progress)
    for (const { along, ring } of rings) ring.classList.toggle('on', progress >= along)
  })
  return ch
}

/**
 * A horizon's run from `x0` to `x1` at `y`: a lens 3.2 thick at its middle and
 * fine at its ends, its heights to hundredths.
 */
export function lens(x0: number, x1: number, y: number): string {
  const [a, b]         = [x0 + (x1 - x0) * 0.3, x0 + (x1 - x0) * 0.7]
  const [mid, up, low] = [y, y - 1.6, y + 1.6].map(v => +v.toFixed(2)) as [number, number, number]
  return `M${x0} ${mid}C${a} ${up} ${b} ${up} ${x1} ${mid}C${b} ${low} ${a} ${low} ${x0} ${mid}Z`
}

/**
 * The opening's map carried past where the coastline's data ends: the ground
 * beyond the data's box, which ends at 71.8 degrees west, and Vermont's
 * corner, which the coastline leaves out, both drawn as land, so the land runs
 * on to the frame's left edge, then the sea's depth steps and lines under the
 * swaths and the land's height steps and lines over the land, each level
 * arriving outward from the shore on the slide's first beat. `scale` sets the
 * coast's size about the frame's lower right corner.
 */
export function terrainMap(
  sc    : Scene,
  scale : number,
  style : 'tk-terrain-quiet' | 'tk-terrain-steps'
): site.Plated {
  const ch = openingWater(sc)
  ch.group.setAttribute('transform', `translate(${W} ${H}) scale(${scale}) translate(${-W} ${-H})`)
  ch.group.classList.add('tk-terrain', style)
  const [x0, y0] = localOf(scale, [0, 0])
  const frame    = { height: H / scale, width: W / scale, x: x0, y: y0 }
  svg.assign(ch.group.querySelector('clipPath rect')!, frame)
  ch.inner.prepend(svg.node('rect', { ...frame, class: 'tk-land' }))
  const [ax, ay] = ch.degrees([-71.8, 45.9])
  const [bx, by] = ch.degrees([-65.9, 42.3])
  svg.assign(ch.inner.querySelector('rect.tk-sea')!, { height: by - ay, width: bx - ax, x: ax, y: ay })
  const traced = (flat: readonly number[], close = false): string => {
    const points = svg.pairsOf(flat).map(ch.degrees)
    return close ? svg.polygon(points) : svg.trail(points)
  }
  const depth = sc.g({ class: 'tk-depth' })
  ch.world.insertBefore(depth, ch.under)
  const height = sc.g({ class: 'tk-height' })
  ch.world.querySelector('use.tk-land')!.after(height)
  sc.el('path', { class: 'tk-land', d: traced(terrain.notch, true) }, height)
  levels(sc, traced, depth, height)
  // The coastline's ring also runs along its box's inland edge and up the Connecticut River, where it leaves
  // Vermont out, and no shore lies west of 71.3 degrees west in the frame, so the pen line stays east of it.
  const [cut] = ch.degrees([-71.3, 44])
  const keep  = svg.node('clipPath', { id: sc.id('shore') }, ch.defs)
  svg.node('rect', { height: frame.height, width: frame.x + frame.width - cut, x: cut, y: frame.y }, keep)
  for (const line of ch.world.querySelectorAll('.tr-coast')) {
    line.setAttribute('clip-path', `url(#${keep.id})`)
  }
  return ch
}

/**
 * The title the site draws today, the name with the monogram as its m on a
 * fine horizon, its letters' left edge at `x` and their baseline at
 * `baseline`, `wide` across the letters. In its own units the letters span the
 * ink `title.json` measures and stand on 184, the horizon and the water's
 * dashes beneath them.
 */
export function titleMark(x: number, baseline: number, wide: number, parent: Element): SVGGElement {
  const scale = wide / measured.ink.wide
  const place = `translate(${(x - measured.ink.x0 * scale).toFixed(2)} `
              + `${(baseline - 184 * scale).toFixed(2)}) scale(${scale.toFixed(4)})`
  const group = svg.node('g', { class: 'tk-wordmark', transform: place }, parent)
  svg.node('use', { height: measured.view[1]!, href: `#${TITLE}`, width: measured.view[0]! }, group)
  return group
}
