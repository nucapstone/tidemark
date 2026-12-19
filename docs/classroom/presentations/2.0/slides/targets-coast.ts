/**
 * Slide 9's coast, Cape Neddick to Machias, with every target's mark at its
 * site, pushed apart where sites share a harbor and tied to its site by a
 * short leader, and each region named beside a sample of its shape.
 */
import type { Scene }                                  from '../../beats/scene.ts'
import { fx, show }                                    from './motion.ts'
import { EASE, run }                                   from './timeline.ts'
import { feathered }                                   from './yardstick-coast.ts'
import { REGIONS, TARGETS, type Target }               from './targets-data.ts'
import { SAID }                                        from './targets-said.ts'
import { mark, sample }                                from './targets-marks.ts'
import { FAR, MAP_PACE, layersOf, ranks }              from './targets-states.ts'

const BOX = [870, 396, 700, 440] as const
const GAP = 27
const RANKS = ranks(TARGETS)

type Site = { at: [number, number], target: Target, x: number, y: number }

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
        let d  = Math.hypot(dx, dy)
        if (d >= GAP) continue
        if (d < 0.01) { dx = Math.cos(i * 2.4); dy = Math.sin(i * 2.4); d = 1 }
        const move = (GAP - d) / 2 / d
        p.x += dx * move
        p.y += dy * move
      }
    }
  }
  return sites
}

/**
 * The region names, each at the land side of its marks.
 */
function key(sc: Scene, sites: readonly Site[], parent: Element): SVGGElement {
  const group = sc.g({ opacity: 0 }, parent)
  for (const [kind, region] of REGIONS.entries()) {
    const own = sites.filter(site => site.target.region === kind)
    const x   = Math.min(...own.map(site => site.x)) - 44
    const y   = own.reduce((sum, site) => sum + site.y, 0) / own.length
    sample(sc, kind as 0 | 1 | 2, 6, sc.g({ transform: `translate(${fx(x + 18)} ${fx(y - 8)})` }, group), region.hue)
    sc.text(x, y, region.name, 'tk-label', { style: `fill:var(${region.hue})` }, group)
  }
  return group
}

/**
 * The coast with its marks, where each target's site stands, and a painter of
 * both at `now`.
 */
export function coast(sc: Scene) {
  const ch    = feathered(sc, BOX, 12)
  const sites = pushed(TARGETS.map(target => {
    const [x, y] = ch.P(target)
    return { at: [x, y] as [number, number], target, x, y }
  }))
  const leads = sc.g({ opacity: 0 }, sc.svg)
  for (const { at, x, y } of sites) {
    if (Math.hypot(x - at[0], y - at[1]) > 4) sc.el('path', { class: 'tk-tg-leader', d: `M${fx(at[0])} ${fx(at[1])}L${fx(x)} ${fx(y)}` }, leads)
  }
  const pips  = sites.map(site => {
    const group = sc.g({ transform: `translate(${fx(site.x)} ${fx(site.y)})` })
    const inner = sc.g({}, group)
    return { ...site, group, inner, it: mark(sc, inner, 6, site.target.region, REGIONS[site.target.region].hue) }
  })
  const names = key(sc, sites, sc.svg)
  const lonward = pips.toSorted((a, b) => a.target.longitude - b.target.longitude)
  return {
    sites: new Map(sites.map(site => [site.target, [site.x, site.y] as const])),
    paint(now: number): void {
      show(ch.group, run(now, SAID.seventeen - 0.2, 0.9))
      show(leads, run(now, SAID.seventeen + 0.5, 0.4, EASE.line))
      names.setAttribute('opacity', fx(run(now, SAID.seventeen + 1.6, 0.6, EASE.line) * (1 - run(now, SAID.four - 0.4, 0.3, EASE.line))))
      for (const pip of pips) {
        const k = lonward.indexOf(pip)
        const far = FAR.indexOf(pip.target)
        const land = run(now, SAID.seventeen + 0.3 + k * 0.06, 0.52, EASE.spring)
        const swell = far < 0 ? 1 : 1 + 0.5 * Math.sin(Math.PI * run(now, SAID.four - 0.3 + far * 0.09, 0.6, EASE.inOut))
        pip.group.setAttribute('opacity', fx(Math.min(1, land * 2)))
        pip.inner.setAttribute('transform', `scale(${(Math.max(0.2, 0.2 + 0.8 * land) * swell).toFixed(3)})`)
        pip.it.paint(layersOf(now, pip.target, RANKS, MAP_PACE, 1.8))
      }
    }
  }
}
