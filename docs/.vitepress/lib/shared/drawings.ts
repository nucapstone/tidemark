import {
  CHAIN,
  COAST,
  type Coast,
  type Plate,
  SECTION,
  plate,
  shoreline,
  staff,
  swell
} from './recorder.ts'
import { BEAM, craft, dimension, gauge, pip, swath } from './marks.ts'
import { FOCUSES, type Focus, of } from './paint.ts'
import { type Point, el, fmt, range, trail, words } from './svg.ts'

const TAU = Math.PI * 2

/** How far above the scene the craft sits, which both the wide view and the satellite's own frame read. */
const RISE = 56

/** Which source a mark belongs to, so a framed detail can fade everything else. */
const role = (name: Focus) => ({ 'data-role': name })

/**
 * The coast in section, where each of four errors enters the comparison. The
 * swath stops short of the shore, which is both truer and what clears the
 * space around the gauge.
 */
export function coastSection(focus?: Focus, coast: Coast = COAST, share = 1): string {
  const spec  = SECTION
  const shore = shoreline(coast)
  const sea   = (x: number) => swell(x, coast)
  const water = range(40, coast.shoreline, 4).map(x => [x, sea(x)] as Point)
  const bed   = shore.filter(([x]) => x <= coast.shoreline)
  const near  = coast.sensor - coast.standoff
  const orbit = [coast.apex, RISE] as Point
  const [built, cone, sensor] = gauge(coast.sensor, coast.deck, sea(coast.sensor))

  return plate('A satellite images the sea in two swaths that stop short of a pier, where a sensor reads the distance down to the same water, with the water’s height drawn solid and the sensor’s height dashed from a datum', [
    el('g', { class: focus ? `tr-focus tr-focus-${focus}` : '' }, [
      ...staff(36, 40, coast.datum, spec),
      el('path', { class: of('sea'), ...role('water'), d: `${trail(water)} ${trail(bed).replace('M', 'L')} L40 ${fmt(bed.at(-1)![1])} Z` }),
      el('path', { class: of('land'), d: `${trail(shore)} L40 ${fmt(shore.at(-1)![1])} L40 ${fmt(spec.height)} L960 ${fmt(spec.height)} Z` }),
      el('g', role('satellite'), swath(orbit, sea, coast, near)),
      el('path', { class: of('ground'), d: trail(shore) }),
      el('path', { class: of('trace'), ...role('water'), d: trail(water) }),
      el('path', { class: of('datum'), d: `M40 ${fmt(coast.datum)} H960` }),
      el('g', role('gauge'), [built!, cone!]),
      // The sensor is what both the gauge's own reading and its installed height are about,
      // so it carries a role of its own rather than dimming with the pier in either frame.
      el('g', { 'data-role': 'sensor' }, [sensor!]),
      el('g', role('satellite'), [craft(orbit)]),
      el('g', role('satellite'), dimension(470, coast.datum, sea(470))),
      el('g', role('water'), [el('path', { class: of('known'), d: `M${fmt(near)} 286 V298 M${fmt(coast.sensor)} 286 V298 M${fmt(near)} 292 H${fmt(coast.sensor)}` })]),
      el('g', role('height'), [
        el('line', { class: of('witness'), x1: coast.sensor + 12, x2: coast.sensor + 102, y1: coast.deck + 19, y2: coast.deck + 19 }),
        ...dimension(coast.sensor + 96, coast.datum, coast.deck + 19, false)
      ]),
      ...FOCUSES.filter(name => !focus || name === focus).map(name =>
        pip(FOCUSES.indexOf(name) + 1, ...pins(coast, near)[name], share))
    ])
  ], spec)
}

/** Where each source's number sits, and the mark it points at. */
const pins = (coast: Coast, near: number): Record<Focus, readonly [Point, Point]> => ({
  gauge     : [[coast.sensor - 44, coast.deck + 20], [coast.sensor - 7, coast.deck + 28]],
  height    : [[coast.sensor + 156, 292], [coast.sensor + 96, 292]],
  satellite : [[444, 318], [470, 318]],
  water     : [[(near + coast.sensor) / 2, 318], [(near + coast.sensor) / 2, 292]]
})

/** A crop of the scene, as the origin and the span a viewBox takes. */
type Crop = readonly [number, number, number, number]

/** How much paper a frame leaves around the marks it is cut for. */
const MARGIN = 26

/**
 * The shape every framed detail takes, and the closest any of them is cut. One
 * shape across the four reads as four details of one drawing rather than as
 * four drawings, and the limit keeps a source whose marks cover little ground
 * from magnifying the paper past what those marks can carry.
 */
const FRAME = { closest: 2.4, shape: 16 / 9 }

/**
 * The ground each source's own marks cover, which is what its frame is cut
 * around. Every corner is read off the same coast the scene is drawn from, so
 * moving the pier or the orbit carries each frame with it.
 */
const covers = (coast: Coast, sea: (x: number) => number): Record<Focus, readonly Point[]> => {
  const near = coast.sensor - coast.standoff
  return {
    gauge     : [[coast.sensor - 40, coast.deck - 8], [coast.sensor + 40, sea(coast.sensor) + 16]],
    height    : [[coast.sensor - 14, coast.deck], [coast.sensor + 102, coast.datum]],
    satellite : [[coast.apex - coast.nadir - coast.reach, RISE - 20], [near, coast.datum]],
    water     : [[near, sea(near) - 14], [coast.sensor, coast.datum]]
  }
}

/** The crop a set of points falls inside, with the paper every frame leaves around them. */
const around = (points: readonly Point[]): Crop => {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN]
  return [left, top, Math.max(...xs) + MARGIN - left, Math.max(...ys) + MARGIN - top]
}

/** That crop grown about its own center until it takes the shape and the closest cut a frame allows. */
const shaped = ([left, top, across, down]: Crop, spec: Plate): Crop => {
  const wide = Math.max(across, down * FRAME.shape, spec.width / FRAME.closest)
  const tall = wide / FRAME.shape
  return [left - (wide - across) / 2, top - (tall - down) / 2, wide, tall]
}

/** That crop held inside the plate it is cut from, moved off an edge it runs over. */
const held = ([left, top, across, down]: Crop, spec: Plate): Crop => {
  const fit = Math.min(1, spec.width / across, spec.height / down)
  const [wide, tall] = [across * fit, down * fit]
  return [
    Math.min(Math.max(left, 0), spec.width - wide),
    Math.min(Math.max(top, 0), spec.height - tall),
    wide,
    tall
  ]
}

/**
 * One source cut from that same scene, for the head of the section explaining
 * it. Everything else falls back, so a frame reads as a detail of the whole
 * rather than a drawing of its own.
 */
export function errorFrame(focus: Focus, coast: Coast = COAST): string {
  const spec  = SECTION
  const sea   = (x: number) => swell(x, coast)
  const marks = [...covers(coast, sea)[focus], ...pins(coast, coast.sensor - coast.standoff)[focus]]
  const box   = held(shaped(around(marks), spec), spec)
  return coastSection(focus, coast, box[2] / spec.width)
    .replace(/viewBox="[^"]*"/u, `viewBox="${box.map(fmt).join(' ')}"`)
}

/**
 * The three lengths the comparison rests on, stacked on one vertical so the
 * sum is seen rather than asserted. The water's height and the gauge's reading
 * add to the sensor's height, which is the one the project is after.
 */
export function measurementChain(coast: Coast = COAST): string {
  const spec              = CHAIN
  const [water, datum]    = [380, 600]
  const face              = 256
  const [column, offset]  = [506, 44]
  const orbit             = [250, 60] as Point
  const sea               = (x: number) => water + 4 * Math.sin(TAU * x / 110)
  const surface           = range(110, 470, 4).map(x => [x, sea(x)] as Point)

  return plate('A satellite above a stretch of water and a sensor on a post, with the water’s height and the sensor’s reading stacked beside the dashed height the two of them add up to', [
    ...staff(28, 40, datum, spec),
    craft(orbit),
    el('path', { class: of('sea'), d: `${trail(surface)} L470 ${fmt(datum)} L110 ${fmt(datum)} Z` }),
    ...swath(orbit, sea, BEAM),
    el('path', { class: of('trace'), d: trail(surface) }),
    ...gauge(392, coast.deck + 44, water),
    el('path', { class: of('datum'), d: `M60 ${fmt(datum)} H540` }),
    ...([['satellite', water, 470], ['gauge', face, 410]] as const).map(([tone, y, from]) =>
      el('g', { class: `tr-tone-${tone}` }, [el('line', { class: of('witness'), x1: from, x2: column + 6, y1: y, y2: y })])),
    el('g', { class: 'tr-tone-satellite' }, dimension(column, datum, water)),
    el('g', { class: 'tr-tone-gauge' }, dimension(column, water, face)),
    ...dimension(column + offset, datum, face, false),
    ...([['h', (datum + water) / 2], ['d', (water + face) / 2], ['z', (datum + face) / 2]] as const)
      .map(([letter, y], index) => words(letter, { class: of('serif'), x: column - 24 + (index === 2 ? offset + 48 : 0), y: y + 6 }))
  ], spec)
}
