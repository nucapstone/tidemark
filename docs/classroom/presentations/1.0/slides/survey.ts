/**
 * Slide 2, Who Reads Maine's Tide: the three networks counted, each in a glyph
 * of its own whose fill is a wash of its hue inside an outline of it, so where
 * gauges overlap both outlines show through each other, their marks flying
 * from the counts onto a map open on the frame's right whose land is a fine
 * hatch of the shore's sand, the way a chart marks land, and the survey each
 * low-cost gauge waits on. The transitions read its marks in the order it
 * draws them.
 */
import { Plate }             from '../../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING }          from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { type Point, node }  from '../../../../.vitepress/lib/shared/svg.ts'
import type { Scene, Slide } from '../../beats/scene.ts'
import * as gauges           from '../../stage/gauges.ts'
import * as schemas          from '../../stage/schemas.ts'
import * as site             from '../../stage/site.ts'
import { ramp, share }       from '../../stage/svg.ts'
import { counter, heading }  from '../../stage/type.ts'

/**
 * Which side of its point a name runs from.
 */
type Anchor = 'end' | 'middle' | 'start'

/**
 * Where a place's name stands against its station's mark: the station's id,
 * the name, how far off the mark it stands, and which side of that point it
 * runs from.
 */
type Placed = readonly [station: string, name: string, dx: number, dy: number, anchor: Anchor]

/**
 * A shape a network's glyph takes.
 */
type Shape = 'diamond' | 'disc'

/**
 * Each network: its gauges, the beat it comes in on, its class, its glyph and
 * its size, how far apart its units stand, and its label and note.
 */
const NETWORKS = [
  {
    beat   : 0,
    cls    : 'tk-noaa',
    gap    : 28,
    gauges : gauges.NOAA,
    label  : 'NOAA stations',
    note   : '$75,000 to over $1 million to install',
    r      : 10,
    shape  : 'disc'
  },
  {
    beat   : 1,
    cls    : 'tk-usgs',
    gap    : 28,
    gauges : gauges.USGS,
    label  : 'USGS gauges',
    note   : 'On the Kennebec and the Saco',
    r      : 8.5,
    shape  : 'diamond'
  },
  {
    beat   : 2,
    cls    : 'tk-lowcost',
    gap    : 18,
    gauges : gauges.LOWCOST,
    label  : 'Low-cost gauges',
    note   : 'Hohonu, Greenstream, and Brown',
    r      : 6.5,
    shape  : 'disc'
  }
] as const
/**
 * Where each place's name stands against its gauge's mark, clear of the mark
 * and its neighbors, by its station's id.
 */
const PLACES: readonly Placed[] = [
  ['NWLON_8410140', 'Eastport', -20, 32, 'end'],
  ['NWLON_8411060', 'Cutler', 0, 46, 'middle'],
  ['NWLON_8413320', 'Bar Harbor', 18, 38, 'start'],
  ['NWLON_8418150', 'Portland', 20, 28, 'start'],
  ['NWLON_8419870', 'Seavey Island', 20, 8, 'start']
]
/**
 * The gauges' places on the whole stage, as the opening frames the coast,
 * which orders each network's gauges along the coast.
 */
const SPREAD = new Plate(gauges.GAUGES, { ...SETTLING.plate, height: schemas.H, pad: 90, width: schemas.W })
/**
 * The coast's two ends on the whole stage, Seavey Island and Eastport.
 */
const ENDS = (['NWLON_8419870', 'NWLON_8410140'] as const).map(station =>
  SPREAD.at(gauges.BY_STATION.get(station)!))

/**
 * How far along the coast a gauge stands, from 0 at Seavey Island to 1 at
 * Eastport.
 */
const alongCoast = (gauge: gauges.Gauge): number => share(SPREAD.at(gauge), ENDS[0]!, ENDS[1]!)

/**
 * `members` ordered along the coast, from Seavey Island to Eastport.
 */
const byCoast = (members: readonly gauges.Gauge[]): gauges.Gauge[] =>
  members.toSorted((one, other) => alongCoast(one) - alongCoast(other))

/**
 * A glyph at `at`, `r` its size, its fill a wash of its network's hue under an
 * outline of it.
 */
function glyph(shape: Shape, [x, y]: Point, r: number, parent: Element): SVGGElement {
  const group   = node('g', {}, parent)
  const k       = r * 1.28
  const diamond = `M${x} ${y - k}L${x + k} ${y}L${x} ${y + k}L${x - k} ${y}Z`
  if (shape === 'disc') node('circle', { class: 'tk-glyph-body', cx: x, cy: y, r }, group)
  else node('path', { class: 'tk-glyph-body', d: diamond }, group)
  return group
}

/**
 * Slide 2's map, its land hatched.
 */
function hatchedMap(sc: Scene): site.Plated {
  const ch = openMap(sc, [720, 0, 880, 900], 300, 70)
  ch.group.classList.add('tk-map-hatch')
  const hatch = node('pattern', {
    height           : 7,
    id               : sc.id('hatch'),
    patternTransform : 'rotate(45)',
    patternUnits     : 'userSpaceOnUse',
    width            : 7
  }, ch.defs)
  node('line', { class: 'tk-hatch-line', x1: 0, x2: 0, y1: 0, y2: 7 }, hatch)
  const land = ch.world.querySelector('use.tk-land')!
  land.after(node('use', {
    'fill'      : `url(#${hatch.id})`,
    'fill-rule' : 'evenodd',
    'href'      : land.getAttribute('href')
  }))
  return ch
}

/**
 * One network's row, its count, its label, and its note at the left, coming
 * in on its beat, a unit for each gauge growing in under it as that gauge's
 * mark flies from it onto the map, into `layer`.
 *
 * Returns:
 *   Where each gauge's mark lands on the map.
 */
function network(sc: Scene, ch: site.Plated, layer: SVGGElement, index: number): Point[] {
  const { beat, cls, gap, gauges: members, label, note, r, shape } = NETWORKS[index]!
  const y     = 316 + index * 150
  const row   = sc.g({ class: cls })
  const count = sc.text(schemas.BOX.left, y, '0', 'tk-title tk-net', {}, row)
  counter(sc, count, beat, members.length, { duration: 0.9 })
  sc.text(176, y - 30, label, 'tk-label-ink tk-net', {}, row)
  sc.text(176, y + 4, note, 'tk-small', {}, row)
  sc.at(beat, row, 'rise')
  return byCoast(members).map((gauge, k) => {
    const slot: Point = [176 + r + k * gap, y + 44]
    const unit        = node('g', { class: cls, style: `transition-delay: ${k * 30}ms` }, sc.svg)
    glyph(shape, slot, r, unit)
    sc.at(beat, unit, 'grow')
    const [mx, my] = ch.P(gauge)
    const flight   = `--fx: ${(slot[0] - mx).toFixed(1)}px; --fy: ${(slot[1] - my).toFixed(1)}px; `
                   + `transition-delay: ${160 + k * 40}ms`
    const mark = node('g', { class: `gauge ${cls} tk-fly`, style: flight }, layer)
    glyph(shape, [mx, my], r, sc.at(beat, mark, 'fade'))
    return [mx, my]
  })
}

/**
 * Each place the map names, over the marks.
 */
function places(sc: Scene, ch: site.Plated): void {
  const labels = sc.g()
  for (const [station, name, dx, dy, anchor] of PLACES) {
    const [x, y] = ch.P(gauges.BY_STATION.get(station)!)
    sc.text(x + dx, y + dy, name, 'tk-label tk-on-chart text-quiet', { 'text-anchor': anchor }, labels)
  }
}

/**
 * The survey each low-cost gauge needs: a ring blooming round each on the
 * last beat and swelling gently, under the closing line.
 */
function surveyed(sc: Scene, low: readonly Point[], layer: SVGGElement): void {
  const halos = sc.g({}, layer)
  const rings = low.map(([cx, cy], k) =>
    sc.el('circle', {
      class : 'tk-stroke-z tk-bloom-ring',
      cx    : cx,
      cy    : cy,
      r     : 14,
      style : `transition-delay: ${k * 30}ms`
    }, halos))
  sc.on(beat => { for (const ring of rings) ring.classList.toggle('on', beat >= 3) })
  sc.tick(s => {
    const r = 14 + 2.5 * Math.sin(s.clock() * 2.4)
    for (const ring of rings) ring.r.baseVal.value = r
  })
  const close = sc.g()
  sc.el('circle', { class: 'tk-stroke-z tk-survey-ring', cx: schemas.BOX.left + 14, cy: 741, r: 14 }, close)
  const words = 'Each reading waits on a survey of its sensor.'
  sc.text(schemas.BOX.left + 44, 750, words, 'tk-lede text-ube-text', {}, close)
  sc.at(3, close, 'rise')
}

/**
 * A map open on the frame's right at `box`, with no window: its left edge
 * fades into the ground over `fade`, and it clears under the speaker's corner.
 */
export function openMap(
  sc   : Scene,
  box  : readonly [number, number, number, number],
  fade : number,
  pad  : number
): site.Plated {
  const ch    = site.plate(sc, box, pad)
  const defs  = ch.defs
  const id    = sc.id('open')
  const frame = { height: schemas.H, width: schemas.W, x: 0, y: 0 }
  ramp('linearGradient', {
    id : `${id}x`,
    x1 : box[0],
    x2 : box[0] + fade,
    y1 : 0,
    y2 : 0
  }, [[0, 0], [1, 1]], defs)
  const edge = node('mask', {
    ...frame,
    'id'        : `${id}mx`,
    'mask-type' : 'alpha',
    'maskUnits' : 'userSpaceOnUse'
  }, defs)
  node('rect', { ...frame, fill: `url(#${id}x)` }, edge)
  ramp('radialGradient', {
    cx : schemas.SPOT.cx,
    cy : schemas.SPOT.cy,
    id : `${id}r`,
    r  : 330
  }, [[0, 0], [0.42, 0], [1, 1]], defs)
  const clear = node('mask', {
    ...frame,
    'id'        : `${id}mr`,
    'mask-type' : 'alpha',
    'maskUnits' : 'userSpaceOnUse'
  }, defs)
  node('rect', { ...frame, fill: `url(#${id}r)` }, node('g', { mask: `url(#${id}mx)` }, clear))
  ch.inner.setAttribute('mask', `url(#${id}mr)`)
  return ch
}

/**
 * Slide 2's flying mark for the gauge at `station`, in its drawing `svg`.
 */
export const readerMark = (svg: SVGSVGElement, station: string): SVGGElement =>
  readerMarks(svg)[readerOrder().indexOf(gauges.BY_STATION.get(station)!)]!

/**
 * Slide 2's flying marks, read network by network in the order it draws them.
 */
export const readerMarks = (svg: SVGSVGElement): SVGGElement[] =>
  NETWORKS.flatMap(drawn => [...svg.querySelectorAll<SVGGElement>(`.tk-fly.${drawn.cls}`)])

/**
 * Slide 2's gauges in the order it draws their marks and units, each network
 * along the coast.
 */
export const readerOrder = (): gauges.Gauge[] => NETWORKS.flatMap(drawn => byCoast(drawn.gauges))

/**
 * Slide 2, Who Reads Maine's Tide, in four beats: NOAA, USGS, the low-cost
 * gauges, and the survey each needs.
 */
export const SURVEY: Slide = {
  beats : ['NOAA', 'USGS', 'Low-cost gauges', 'Each needs a survey'],
  cls   : 'tk-survey',
  name  : 'Who Reads Maine’s Tide',

  draw(sc) {
    const ch = hatchedMap(sc)
    heading(sc, 'Introduction', 'Who reads Maine’s tide')
    const flying = sc.g()
    // The marks are drawn low-cost first and NOAA last, so the federal stations sit on top where they crowd.
    const layers = NETWORKS.map(() => sc.g({}, flying)).toReversed()
    places(sc, ch)
    const landed = NETWORKS.map((_, index) => network(sc, ch, layers[index]!, index))
    surveyed(sc, landed.at(-1)!, layers.at(-1)!)
  }
}
