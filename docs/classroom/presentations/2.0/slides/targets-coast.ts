/**
 * Slide 9's coast, Cape Neddick to Machias, with every target's mark at its
 * site, pushed apart where sites share a harbor and tied to its site by a
 * short leader, and each region named beside a sample of its shape.
 */
import type { Scene } from '../../beats/scene.ts'
import type { Located } from '../../stage/gauges.ts'
import { recorded } from '../../stage/site.ts'
import { alpha, fx, put, show } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { glide, swell } from './targets-motion.ts'
import { REGIONS, TARGETS, type Target } from './targets-data.ts'
import { SAID } from './targets-said.ts'
import { mark, sample } from './targets-marks.ts'
import { FAR, MAP_PACE, layersOf, ranks } from './targets-states.ts'

/**
 * The window the shore shows in, stepped clear of the speaker's corner, as the
 * two rectangles it is made of.
 */
const CLEAR = [
  [884, 419, 642, 212],
  [884, 631, 342, 198]
] as const
/**
 * Stage units to one pixel of the window's still image, fine enough for a blur
 * of `SOFT` units.
 */
const COARSE = 4
/**
 * Where the window's still image lies on the stage, taking in the whole blur.
 */
const FEATHER = { height: 508, width: 740, x: 836, y: 371 } as const
/**
 * The standard deviation of the blur at the window's edges, in stage units.
 */
const SOFT = 12
/**
 * The map's place on the stage: the longitude and latitude at one point of it,
 * the stage units a degree of longitude spans, and the stage point that place
 * falls on.
 */
const FRAME = { at: { latitude: 44, longitude: -68.8 }, degree: 160, x: 1209, y: 604 } as const
const GAP = 27
/**
 * Where each region's key stands, in the regions' order.
 */
const KEYS = [
  [730, 829],
  [960, 583],
  [1240, 445]
] as const
/**
 * The box the site's plate is fitted in before it is moved into place.
 */
const PLATE = [0, 0, 700, 440] as const
const RANKS = ranks(TARGETS)

type Site = { at: [number, number]; target: Target; x: number; y: number }

/**
 * The feathered window as a PNG data URL, so that repainting what it masks runs
 * no blur, or `undefined` where no canvas context is to be had.
 */
export function feathered(): string | undefined {
  const canvas = document.createElement('canvas')
  canvas.height = FEATHER.height / COARSE
  canvas.width = FEATHER.width / COARSE
  const pen = canvas.getContext('2d')
  if (!pen) return undefined
  // A shadow blurs by half its `shadowBlur`, and the shape casting it is drawn one width off the canvas.
  Object.assign(pen, {
    fillStyle: '#fff',
    shadowBlur: (2 * SOFT) / COARSE,
    shadowColor: '#fff',
    shadowOffsetX: canvas.width
  })
  pen.setTransform(1 / COARSE, 0, 0, 1 / COARSE, -FEATHER.x / COARSE - canvas.width, -FEATHER.y / COARSE)
  for (const [left, top, wide, tall] of CLEAR) pen.rect(left, top, wide, tall)
  pen.fill()
  return canvas.toDataURL()
}

/**
 * The sites pushed apart until no two marks stand closer than `GAP`.
 */
function pushed(sites: Site[]): Site[] {
  for (let round = 0; round < 80; round++) {
    for (const [i, p] of sites.entries()) {
      for (const q of sites) {
        if (p === q) continue
        let dx = p.x - q.x
        let dy = p.y - q.y
        let d = Math.hypot(dx, dy)
        if (d >= GAP) continue
        if (d < 0.01) {
          dx = Math.cos(i * 2.4)
          dy = Math.sin(i * 2.4)
          d = 1
        }
        const move = (GAP - d) / 2 / d
        p.x += dx * move
        p.y += dy * move
      }
    }
  }
  return sites
}

/**
 * The key to the three regions, each its mark's shape and name in its hue.
 */
function key(sc: Scene, parent: Element): SVGGElement {
  const group = sc.g({ opacity: 0 }, parent)
  for (const [kind, region] of REGIONS.entries()) {
    const [x, y] = KEYS[kind]!
    sample(sc, kind as 0 | 1 | 2, 6, sc.g({ transform: `translate(${x - 16} ${y - 8})` }, group), region.hue)
    sc.text(x, y, region.name, 'tk-label', { style: `fill:var(${region.hue})` }, group)
  }
  return group
}

/**
 * The shore's line alone, feathered at the edges of its window, with the stage
 * point of a place on it.
 */
function shore(sc: Scene) {
  const { at, dx, dy, fit, scale } = framed()
  const id = sc.id('coast')
  const names = { clip: `${id}k`, edge: `${id}e`, fade: `${id}f`, shore: `${id}s` }
  const group = sc.g({ mask: `url(#${id}m)`, opacity: 0 })
  const still = feathered()
  const { height, width, x, y } = FEATHER
  const soft = still
    ? `<image href="${still}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none"/>`
    : `<path d="${CLEAR.map(([left, top, wide, tall]) => `M${left} ${top}h${wide}v${tall}h${-wide}Z`).join('')}" fill="#fff" filter="url(#${id}b)"/>`
  // The mask and clip sit in the slide's definitions, outside the group that leaves the display while clear.
  sc.defs.insertAdjacentHTML(
    'beforeend',
    `<filter id="${id}b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${SOFT}"/></filter><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900">${soft}</mask>${fit.defined(names, { height: PLATE[3], top: 0 })}`
  )
  const place = sc.g({ transform: `translate(${dx.toFixed(2)} ${dy.toFixed(2)}) scale(${scale.toFixed(4)})` }, group)
  const kept = sc.g({ 'clip-path': `url(#${names.clip})` }, place)
  sc.el('path', { class: 'tk-tg-shore', d: fit.shore, 'vector-effect': 'non-scaling-stroke' }, kept)
  return { at, group }
}

/**
 * The shore's fit, the scale and offset that take it to the stage, and the
 * stage point it draws a place at.
 */
export function framed() {
  const fit = recorded.fitOf([...PLATE])
  const west = fit.at(FRAME.at)
  const east = fit.at({ latitude: FRAME.at.latitude, longitude: FRAME.at.longitude + 1 })
  const scale = FRAME.degree / (east[0] - west[0])
  const dx = FRAME.x - scale * west[0]
  const dy = FRAME.y - scale * west[1]
  const at = (place: Located): [number, number] => {
    const [x, y] = fit.at(place)
    return [scale * x + dx, scale * y + dy]
  }
  return { at, dx, dy, fit, scale }
}

/**
 * The coast with its marks, where each target's site stands, and a painter of
 * both at `now`.
 */
export function coast(sc: Scene) {
  const coastline = shore(sc)
  const sites = pushed(
    TARGETS.map(target => {
      const [x, y] = coastline.at(target)
      return { at: [x, y] as [number, number], target, x, y }
    })
  )
  const leads = sc.g({ opacity: 0 }, sc.svg)
  for (const { at, x, y } of sites) {
    if (Math.hypot(x - at[0], y - at[1]) > 4) {
      const d = `M${fx(at[0])} ${fx(at[1])}L${fx(x)} ${fx(y)}`
      sc.el('path', { class: 'tk-tg-leader', d, 'stroke-width': 1.4 }, leads)
    }
  }
  const pips = sites.map(site => {
    const group = sc.g({ transform: `translate(${fx(site.x)} ${fx(site.y)})` })
    const inner = sc.g(FAR.includes(site.target) ? { 'data-far': '' } : {}, group)
    return { ...site, group, inner, it: mark(sc, inner, 6, site.target.region, REGIONS[site.target.region].hue) }
  })
  const names = key(sc, sc.svg)
  const lonward = pips.toSorted((a, b) => a.target.longitude - b.target.longitude)
  return {
    sites: new Map(sites.map(site => [site.target, [site.x, site.y] as const])),
    paint(now: number): void {
      const drawn = run(now, SAID.seventeen - 0.2, 0.9)
      show(coastline.group, drawn)
      // WebKit draws a group's mask and clip even where the group is clear.
      put(coastline.group, 'display', drawn > 0 ? 'inline' : 'none')
      show(leads, run(now, SAID.seventeen + 0.5, 0.4, glide))
      alpha(names, run(now, SAID.seventeen + 1.6, 0.6, glide) * (1 - run(now, SAID.four - 0.4, 0.3, glide)))
      for (const pip of pips) {
        const k = lonward.indexOf(pip)
        const far = FAR.indexOf(pip.target)
        const land = run(now, SAID.seventeen + 0.3 + k * 0.06, 0.52, EASE.spring)
        const grown = far < 0 ? 1 : 1 + 0.5 * swell(run(now, SAID.four - 0.3 + far * 0.09, 0.6, EASE.line))
        put(pip.group, 'opacity', fx(Math.min(1, land * 2)))
        put(pip.inner, 'transform', `scale(${(Math.max(0.2, 0.2 + 0.8 * land) * grown).toFixed(3)})`)
        pip.it.paint(layersOf(now, pip.target, RANKS, MAP_PACE, 1.8))
      }
    }
  }
}
