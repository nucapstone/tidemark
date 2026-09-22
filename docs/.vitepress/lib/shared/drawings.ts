import * as marks    from './marks.ts'
import * as paint    from './paint.ts'
import * as recorder from './recorder.ts'
import * as svg      from './svg.ts'

/** How far above the scene the craft sits, which both the wide view and the satellite's own frame read. */
const RISE = 56

/** Which source a mark belongs to, so a framed detail can fade everything else. */
const role = (name: paint.Focus) => ({ 'data-role': name })

/**
 * The coast in section, where each of four errors enters the comparison. The
 * swath stops short of the shore, which is both truer and what clears the
 * space around the gauge.
 */
export function coastSection(focus?: paint.Focus, coast: recorder.Coast = recorder.COAST, share = 1): string {
  const spec                  = recorder.SECTION
  const shore                 = recorder.shoreline(coast)
  const sea                   = (x: number) => recorder.swell(x, coast)
  const water                 = svg.range(40, coast.shoreline, 4).map(x => [x, sea(x)] as svg.Point)
  const bed                   = shore.filter(([x]) => x <= coast.shoreline)
  const near                  = coast.sensor - coast.standoff
  const orbit                 = [coast.apex, RISE] as svg.Point
  const [fade, built, cone, sensor] = marks.gauge(coast.sensor, coast.deck, sea(coast.sensor))

  return recorder.plate('A satellite images the sea in two swaths that stop short of a '
                      + 'pier, where a sensor reads the distance down to the same water, with '
                      + 'the water’s height drawn solid and the sensor’s height dashed from a '
                      + 'datum', [
    svg.el('g', { class: focus ? `tr-focus tr-focus-${focus}` : '' }, [
      ...recorder.staff(36, 40, coast.datum, spec),
      svg.el('path', { class: paint.of('sea'), ...role('water'), d: `${svg.trail(water)} ${svg.trail(bed).replace('M', 'L')} L40 ${svg.fmt(bed.at(-1)![1])} Z` }),
      svg.el('path', { class: paint.of('land'), d: `${svg.trail(shore)} L40 ${svg.fmt(shore.at(-1)![1])} L40 ${svg.fmt(spec.height)} L960 ${svg.fmt(spec.height)} Z` }),
      svg.el('g', role('satellite'), marks.swath(orbit, sea, coast, near)),
      svg.el('path', { class: paint.of('ground'), d: svg.trail(shore) }),
      svg.el('path', { class: paint.of('trace'), ...role('water'), d: svg.trail(water) }),
      svg.el('path', { class: paint.of('datum'), d: `M40 ${svg.fmt(coast.datum)} H960` }),
      fade!,
      svg.el('g', role('gauge'), [built!, cone!]),
      // The sensor is what both the gauge's own reading and its installed height are about,
      // so it carries a role of its own rather than dimming with the pier in either frame.
      svg.el('g', { 'data-role': 'sensor' }, [sensor!]),
      svg.el('g', role('satellite'), [marks.craft(orbit)]),
      svg.el('g', role('satellite'), marks.dimension(470, coast.datum, sea(470))),
      svg.el('g', role('water'), [svg.el('path', { class: paint.of('known'), d: `M${svg.fmt(near)} 286 V298 M${svg.fmt(coast.sensor)} 286 V298 M${svg.fmt(near)} 292 H${svg.fmt(coast.sensor)}` })]),
      svg.el('g', role('height'), [
        svg.el('line', { class: paint.of('witness'), x1: coast.sensor + 12, x2: coast.sensor + 102, y1: coast.deck + 19, y2: coast.deck + 19 }),
        ...marks.dimension(coast.sensor + 96, coast.datum, coast.deck + 19, false)
      ]),
      ...paint.FOCUSES.filter(name => !focus || name === focus).map(name =>
        marks.pip(paint.FOCUSES.indexOf(name) + 1, ...pins(coast, near)[name], share))
    ])
  ], spec)
}

/** Where each source's number sits, and the mark it points at. */
const pins = (coast: recorder.Coast, near: number): Record<paint.Focus, readonly [svg.Point, svg.Point]> => ({
  gauge     : [[coast.sensor - 44, coast.deck + 20], [coast.sensor - 7, coast.deck + 28]],
  height    : [[coast.sensor + 156, 292], [coast.sensor + 96, 292]],
  satellite : [[444, 318], [470, 318]],
  water     : [[(near + coast.sensor) / 2, 318], [(near + coast.sensor) / 2, 292]]
})

/** A crop of the scene, which is the origin and the span its own viewBox takes. */
type Crop = svg.Box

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
const covers = (coast: recorder.Coast, sea: (x: number) => number): Record<paint.Focus, readonly svg.Point[]> => {
  const near = coast.sensor - coast.standoff
  return {
    gauge     : [[coast.sensor - 40, coast.deck - 8], [coast.sensor + 40, sea(coast.sensor) + 16]],
    height    : [[coast.sensor - 14, coast.deck], [coast.sensor + 102, coast.datum]],
    satellite : [[coast.apex - coast.nadir - coast.reach, RISE - 20], [near, coast.datum]],
    water     : [[near, sea(near) - 14], [coast.sensor, coast.datum]]
  }
}

/** The crop a set of points falls inside, with the paper every frame leaves around them. */
const around = (points: readonly svg.Point[]): Crop => {
  const xs          = points.map(([x]) => x)
  const ys          = points.map(([, y]) => y)
  const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN]
  return [left, top, Math.max(...xs) + MARGIN - left, Math.max(...ys) + MARGIN - top]
}

/** That crop grown about its own center until it takes the shape and the closest cut a frame allows. */
const shaped = ([left, top, across, down]: Crop, spec: recorder.Plate): Crop => {
  const wide = Math.max(across, down * FRAME.shape, spec.width / FRAME.closest)
  const tall = wide / FRAME.shape
  return [left - (wide - across) / 2, top - (tall - down) / 2, wide, tall]
}

/** That crop held inside the plate it is cut from, moved off an edge it runs over. */
const held = ([left, top, across, down]: Crop, spec: recorder.Plate): Crop => {
  const fit          = Math.min(1, spec.width / across, spec.height / down)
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
export function errorFrame(focus: paint.Focus, coast: recorder.Coast = recorder.COAST): string {
  const spec    = recorder.SECTION
  const sea     = (x: number) => recorder.swell(x, coast)
  const corners = [...covers(coast, sea)[focus], ...pins(coast, coast.sensor - coast.standoff)[focus]]
  const box     = held(shaped(around(corners), spec), spec)
  return coastSection(focus, coast, box[2] / spec.width)
    .replace(/viewBox="[^"]*"/u, `viewBox="${box.map(svg.fmt).join(' ')}"`)
}

/**
 * The three lengths the comparison rests on, stacked on one vertical so the
 * sum is seen rather than asserted. The water's height and the gauge's reading
 * add to the sensor's height, which is the one the project is after.
 */
export function measurementChain(coast: recorder.Coast = recorder.COAST): string {
  const spec              = recorder.CHAIN
  const [water, datum]    = [380, 600]
  const face              = 256
  const [column, offset]  = [506, 44]
  const orbit             = [250, 60] as svg.Point
  const sensor            = 392
  // The water runs the width of the plate, so the pier stands over it rather than past its edge.
  const [shore, edge]     = [52, spec.width]
  const sea               = (x: number) => water + 4 * Math.sin(recorder.TAU * x / 110)
  const surface           = svg.range(shore, edge, 4).map(x => [x, sea(x)] as svg.Point)

  return recorder.plate('A satellite above a stretch of water and a sensor on a dock, with '
                      + 'the water’s height and the sensor’s reading stacked beside the dashed '
                      + 'height the two of them add up to', [
    ...recorder.staff(28, 40, datum, spec),
    marks.craft(orbit),
    svg.el('path', { class: paint.of('sea'), d: `${svg.trail(surface)} L${svg.fmt(edge)} ${svg.fmt(datum)} L${svg.fmt(shore)} ${svg.fmt(datum)} Z` }),
    ...marks.swath(orbit, sea, marks.BEAM),
    svg.el('path', { class: paint.of('trace'), d: svg.trail(surface) }),
    ...marks.gauge(sensor, coast.deck + 44, water, edge - sensor, false),
    svg.el('path', { class: paint.of('datum'), d: `M${svg.fmt(shore)} ${svg.fmt(datum)} H${svg.fmt(edge)}` }),
    ...([['satellite', water, column + 6], ['gauge', face, column + offset + 6]] as const).map(([tone, y, to]) =>
      svg.el('g', { class: `tr-tone-${tone}` }, [svg.el('line', { class: paint.of('witness'), x1: sensor + 14, x2: to, y1: y, y2: y })])),
    svg.el('g', { class: 'tr-tone-satellite' }, marks.dimension(column, datum, water)),
    svg.el('g', { class: 'tr-tone-gauge' }, marks.dimension(column, water, face)),
    ...marks.dimension(column + offset, datum, face, false),
    ...([['h', (datum + water) / 2], ['d', (water + face) / 2], ['z', (datum + face) / 2]] as const)
      .map(([letter, y], index) => svg.words(letter, { class: paint.of('serif'), x: column - 24 + (index === 2 ? offset + 48 : 0), y: y + 6 }))
  ], spec)
}
