import * as marks    from './marks.ts'
import * as paint    from './paint.ts'
import * as recorder from './recorder.ts'
import * as schemas  from './schemas.ts'
import * as svg      from './svg.ts'

type Crop = svg.Box

const role = (name: paint.Focus) => ({ 'data-role': name })

const grounds = (coast: schemas.Coast, spec: schemas.Plate) => {
  const shore = recorder.shoreline(coast)
  const water = svg.range(coast.offshore, coast.shoreline, 4)
    .map(x => [x, recorder.swell(x, coast)] as svg.Point)
  const bed   = shore.filter(([x]) => x <= coast.shoreline)
  return {
    body : svg.polygon([...water, ...bed, [coast.offshore, bed.at(-1)![1]]]),
    land : svg.polygon([
      ...shore,
      [coast.offshore, shore.at(-1)![1]],
      [coast.offshore, spec.height],
      [spec.width, spec.height]
    ]),
    shore,
    water
  }
}

const heightOf = (coast: schemas.Coast): string[] => {
  const [face, out] = [coast.deck + schemas.GAUGE.face, coast.sensor + coast.callout.witness]
  return [
    svg.el('line', {
      class : paint.of('witness'),
      x1    : coast.sensor + schemas.GAUGE.overhang,
      x2    : out + schemas.ARROW.overrun,
      y1    : face,
      y2    : face
    }),
    ...marks.dimension({ from: coast.datum, known: false, to: face, x: out })
  ]
}

const knownOf = (coast: schemas.Coast): string => {
  const { rule } = coast.callout
  const near     = coast.sensor - coast.standoff
  const tick     = schemas.ARROW.overrun
  const d        = [
    ...[near, coast.sensor].map(x => svg.plumb(x, rule - tick, rule + tick)),
    svg.level(rule, near, coast.sensor)
  ]
  return svg.el('path', { class: paint.of('known'), d: d.join(' ') })
}

/**
 * The coast in section, where each of four errors enters the comparison. The
 * swath stops short of the shore, which is both truer and what clears the
 * space around the gauge.
 */
export function coastSection({ coast = schemas.COAST, focus, share = 1, window }: {
  coast?  : schemas.Coast
  focus?  : paint.Focus
  share?  : number
  window? : svg.Box
} = {}): string {
  const spec   = schemas.SECTION
  const sea    = (x: number) => recorder.swell(x, coast)
  const near   = coast.sensor - coast.standoff
  const orbit  = [coast.apex, coast.orbit] as svg.Point

  const { body, land, shore, water } = grounds(coast, spec)

  const [fade, built, cone, sensor] = marks.gauge({
    deck  : coast.deck,
    water : sea(coast.sensor),
    x     : coast.sensor
  })

  return recorder.plate('A satellite images the sea in two swaths that stop short of a '
                      + 'pier, where a sensor reads the distance down to the same water, with '
                      + 'the water’s height drawn solid and the sensor’s height dashed from a '
                      + 'datum', [
    svg.el('g', { class: focus ? `tr-focus tr-focus-${focus}` : '' }, [
      ...recorder.staff(coast.datum, spec),
      svg.el('path', { class: paint.of('sea'), ...role('water'), d: body }),
      svg.el('path', { class: paint.of('land'), d: land }),
      svg.el('g', role('satellite'), marks.swath(orbit, sea, coast, near)),
      svg.el('path', { class: paint.of('ground'), d: svg.trail(shore) }),
      svg.el('path', { class: paint.of('trace'), ...role('water'), d: svg.trail(water) }),
      svg.el('path', { class: paint.of('datum'), d: svg.level(coast.datum, coast.offshore, spec.width) }),
      fade!,
      svg.el('g', role('gauge'), [built!, cone!]),
      svg.el('g', { 'data-role': 'sensor' }, [sensor!]),
      svg.el('g', role('satellite'), [marks.craft(orbit)]),
      svg.el('g', role('satellite'), marks.dimension({
        from : coast.datum,
        to   : sea(coast.callout.sample),
        x    : coast.callout.sample
      })),
      svg.el('g', role('water'), [knownOf(coast)]),
      svg.el('g', role('height'), heightOf(coast)),
      ...paint.FOCUSES.filter(name => !focus || name === focus).map(name =>
        marks.pip(paint.FOCUSES.indexOf(name) + 1, ...pins(coast, sea)[name], share))
    ])
  ], spec, '', window)
}

/**
 * Where each numbered pin stands and the mark its leader runs to, every leader
 * the same length and each pin standing clear of the marks around its own.
 */
const pins = (
  coast : schemas.Coast,
  sea   : (x: number) => number
): Record<paint.Focus, readonly [svg.Point, svg.Point]> => {
  const { lead, rule, sample, witness } = coast.callout
  const led    = ([x, y]: svg.Point, [across, down]: svg.Point): [svg.Point, svg.Point] => {
    const step = lead / Math.hypot(across, down)
    return [[x + across * step, y + down * step], [x, y]]
  }
  const middle = coast.sensor - coast.standoff / 2
  return {
    gauge     : led([coast.sensor - schemas.GAUGE.cone.neck, coast.deck + schemas.GAUGE.face], [-3, -1]),
    height    : led([coast.sensor + witness, rule], [1, 0]),
    satellite : led([sample, (coast.datum + sea(sample)) / 2], [-1, 0]),
    water     : led([middle, rule], [-1, 1])
  }
}

/**
 * The ground each source's own marks cover, which is what its frame is cut
 * around. Every corner is read off the same coast the scene is drawn from, so
 * moving the pier or the orbit carries each frame with it.
 */
const covers = (
  coast : schemas.Coast,
  sea   : (x: number) => number
): Record<paint.Focus, readonly svg.Point[]> => {
  const near = coast.sensor - coast.standoff
  const out  = coast.sensor + coast.callout.witness + schemas.ARROW.overrun
  return {
    gauge     : [[coast.sensor - 40, coast.deck - 8], [coast.sensor + 40, sea(coast.sensor) + 16]],
    height    : [[coast.sensor - 14, coast.deck], [out, coast.datum]],
    satellite : [[coast.apex - coast.nadir - coast.reach, coast.orbit - 20], [near, coast.datum]],
    water     : [[near, sea(near) - 14], [coast.sensor, coast.datum]]
  }
}

const around = (points: readonly svg.Point[], { margin }: schemas.Framing): Crop => {
  const xs          = points.map(([x]) => x)
  const ys          = points.map(([, y]) => y)
  const [left, top] = [Math.min(...xs) - margin, Math.min(...ys) - margin]
  return [left, top, Math.max(...xs) + margin - left, Math.max(...ys) + margin - top]
}

const shaped = (
  [left, top, across, down] : Crop,
  spec                      : schemas.Plate,
  { closest, shape }        : schemas.Framing
): Crop => {
  const wide = Math.max(across, down * shape, spec.width / closest)
  const tall = wide / shape
  return [left - (wide - across) / 2, top - (tall - down) / 2, wide, tall]
}

const held = ([left, top, across, down]: Crop, spec: schemas.Plate): Crop => {
  const fit          = Math.min(1, spec.width / across, spec.height / down)
  const [wide, tall] = [across * fit, down * fit]
  return [
    svg.clamp(left, 0, spec.width - wide),
    svg.clamp(top, 0, spec.height - tall),
    wide,
    tall
  ]
}

/**
 * One source cut from that same scene, for the head of the section explaining
 * it. Everything else falls back, so a frame reads as a detail of the whole
 * rather than a drawing of its own.
 */
export function errorFrame(
  focus   : paint.Focus,
  coast   : schemas.Coast = schemas.COAST,
  framing : schemas.Framing = schemas.FRAMING
): string {
  const spec    = schemas.SECTION
  const sea     = (x: number) => recorder.swell(x, coast)
  const corners = [...covers(coast, sea)[focus], ...pins(coast, sea)[focus]]
  const window  = held(shaped(around(corners, framing), spec, framing), spec)
  return coastSection({ coast, focus, share: window[2] / spec.width, window })
}

/**
 * The three lengths the comparison rests on, stacked on one vertical so the
 * sum is seen rather than asserted. The water's height and the gauge's reading
 * add to the sensor's height, which is the one the project is after.
 */
export function measurementChain(chain: schemas.Chain = schemas.CHAIN): string {
  const { apart, column, datum, letter, sensor, shore, water, width } = chain
  const face    = chain.deck + schemas.GAUGE.face
  const sea     = (x: number) => water + chain.swell.height * Math.sin(svg.TAU * x / chain.swell.length)
  const surface = svg.range(shore, width, 4).map(x => [x, sea(x)] as svg.Point)
  const names   = [['h', column - letter, datum, water], ['d', column - letter, water, face],
                   ['z', column + apart + letter, datum, face]] as const
  const witness = (y: number, x: number) =>
    svg.el('line', {
      class : paint.of('witness'),
      x1    : sensor + schemas.GAUGE.overhang,
      x2    : x + schemas.ARROW.overrun,
      y1    : y,
      y2    : y
    })

  return recorder.plate('A satellite above a stretch of water and a sensor on a dock, with '
                      + 'the water’s height and the sensor’s reading stacked beside the dashed '
                      + 'height the two of them add up to', [
    ...recorder.staff(datum, chain),
    marks.craft(chain.orbit),
    svg.el('path', { class: paint.of('sea'), d: svg.closedTo(svg.trail(surface), datum, shore, width) }),
    ...marks.swath(chain.orbit, sea, schemas.BEAM),
    svg.el('path', { class: paint.of('trace'), d: svg.trail(surface) }),
    ...marks.gauge({ deck: chain.deck, post: false, reach: width - sensor, water, x: sensor }),
    svg.el('path', { class: paint.of('datum'), d: svg.level(datum, shore, width) }),
    svg.el('g', { class: 'tr-tone-satellite' }, [
      witness(water, column),
      ...marks.dimension({ from: datum, to: water, x: column })
    ]),
    svg.el('g', { class: 'tr-tone-gauge' }, [
      witness(face, column + apart),
      ...marks.dimension({ from: water, to: face, x: column })
    ]),
    ...marks.dimension({ from: datum, known: false, to: face, x: column + apart }),
    ...names.map(([name, x, from, to]) =>
      svg.words(name, { class: paint.of('serif'), dy: '0.32em', x, y: (from + to) / 2 }))
  ], chain)
}
