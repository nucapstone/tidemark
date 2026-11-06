import * as svg from '@tidemark/kit/drawing'

import { LENGTH_ORDER } from './letters.ts'
import * as marks       from './marks.ts'
import * as paint       from './paint.ts'
import * as recorder    from './recorder.ts'
import * as schemas     from './schemas.ts'

/**
 * Where one length of the chain runs, the vertical it stands on, and the marks
 * it carries beside its line.
 */
interface Span {
  from   : number
  marked : readonly string[]
  to     : number
  x      : number
}

const grounds = (coast: schemas.Coast, spec: schemas.Plate, sea: (x: number) => number) => {
  const shore = recorder.shoreline(coast, spec.width)
  const water = svg.sampled(coast.offshore, coast.shoreline, 4, sea)
  const bed   = shore.filter(([x]) => x <= coast.shoreline)
  return {
    body  : svg.polygon([...water, ...bed, [coast.offshore, bed.at(-1)![1]]]),
    shore : shore,
    water : water,
    land  : svg.polygon([
      ...shore,
      [coast.offshore, shore.at(-1)![1]],
      [coast.offshore, spec.height],
      [spec.width, spec.height]
    ])
  }
}

const heightOf = (coast: schemas.Coast): string[] => {
  const [face, out] = [schemas.faceOf(coast.deck), coast.sensor + coast.callout.witness]
  return [
    marks.witness(coast.sensor, out, face),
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
 * A length's letter, set beside the middle of the length it names.
 */
const named = (name: string, x: number, from: number, to: number): string =>
  svg.words(name, { class: paint.of('serif'), dy: '0.32em', x, y: (from + to) / 2 })

/**
 * Where each numbered pin stands and the mark its leader runs to, every leader
 * the same length and each pin standing clear of the marks around its own.
 */
const pins = (
  coast : schemas.Coast,
  sea   : (x: number) => number
): Record<paint.Focus, readonly [svg.Point, svg.Point]> => {
  const { lead, rule, sample, witness } = coast.callout
  const led = ([x, y]: svg.Point, [across, down]: svg.Point): [svg.Point, svg.Point] => {
    const step = lead / Math.hypot(across, down)
    return [[x + across * step, y + down * step], [x, y]]
  }
  const middle = coast.sensor - coast.standoff / 2
  return {
    gauge     : led([coast.sensor, coast.deck + (schemas.GAUGE.face + schemas.GAUGE.hang) / 2], [-3, -1]),
    height    : led([coast.sensor + witness, rule], [1, 0]),
    satellite : led([sample, (coast.datum + sea(sample)) / 2], [-1, 0]),
    water     : led([middle, rule], [-1, 1])
  }
}

const whole = ({ height, width }: schemas.Plate): svg.Box => [0, 0, width, height]

/**
 * The coast in section, where each of four errors enters the comparison. The
 * swath stops short of the shore, which is both truer and what clears the space
 * around the gauge, and the pier runs in to meet the land's shelf.
 */
export function coastSection(coast: schemas.Coast = schemas.COAST): paint.Drawing {
  const spec   = schemas.SECTION
  const sea    = (x: number) => recorder.swell(x, coast)
  const near   = coast.sensor - coast.standoff
  const orbit  = [coast.apex, coast.orbit] as svg.Point
  const pinned = pins(coast, sea)

  const { body, land, shore, water } = grounds(coast, spec, sea)

  const [fade, built, cone, sensor] = marks.gauge({
    deck  : coast.deck,
    reach : coast.shoreline + coast.shelf - coast.sensor,
    water : sea(coast.sensor),
    x     : coast.sensor
  })

  return {
    box   : whole(spec),
    label : 'A satellite images the sea in two swaths that stop short of a pier, where a sensor '
          + 'reads the distance down to the same water, with the water’s height drawn solid and '
          + 'the sensor’s height dashed from a datum',
    marks : [
      ...recorder.staff(coast.datum, spec),
      svg.el('path', { class: paint.of('sea'), d: body }),
      svg.el('path', { class: paint.of('land'), d: land }),
      ...marks.swath(orbit, sea, coast, near),
      svg.el('path', { class: paint.of('ground'), d: svg.trail(shore) }),
      svg.el('path', { class: paint.of('trace'), d: svg.trail(water) }),
      svg.el('path', { class: paint.of('datum'), d: svg.level(coast.datum, coast.offshore, spec.width) }),
      fade!,
      built!,
      cone!,
      sensor!,
      marks.craft(orbit),
      svg.el('g', { class: paint.tone('h') }, marks.dimension({
        from : coast.datum,
        to   : sea(coast.callout.sample),
        x    : coast.callout.sample
      })),
      knownOf(coast),
      ...heightOf(coast),
      ...paint.FOCUSES.map((name, at) => marks.pip(at + 1, ...pinned[name]))
    ]
  }
}

/**
 * The three lengths the comparison rests on, stacked on one vertical so the sum
 * is seen rather than asserted. The water's height and the gauge's reading add
 * to the sensor's height, and each length is drawn in one tone with its heads
 * and its letter, solid where a source measures it and dashed where none does.
 * The record says which lengths a chain carries, so the same drawing stands at
 * a gauge nobody has surveyed, at an anchor, and beside a survey's band.
 */
export function measurementChain(chain: schemas.Chain = schemas.CHAIN): paint.Drawing {
  const { apart, band, column, datum, lengths, letter, orbit, sensor, shore, water, width } = chain
  const face    = schemas.faceOf(chain.deck)
  const sum     = column + apart
  const sea     = (x: number) => water + recorder.wave(x, chain.swell)
  const surface = svg.sampled(shore, width, 4, sea)
  const body    = svg.polygon([...surface, [width, datum], [shore, datum]])
  const atFace  = marks.witness(sensor, sum, face)
  const banded  = band ? [svg.el('rect', {
    class  : paint.of('band'),
    height : band.height,
    width  : band.width,
    x      : sum - band.width / 2,
    y      : face - band.height / 2
  })] : []

  const spans: Record<paint.Length, Span> = {
    d : { from: water, marked: [atFace], to: face, x: column },
    h : { from: datum, marked: [marks.witness(sensor, column, water)], to: water, x: column },
    z : { from: datum, marked: [...lengths.d === undefined ? [atFace] : [], ...banded], to: face, x: sum }
  }

  const drawn = (name: paint.Length): string[] => {
    const { from, marked, to, x } = spans[name]
    const known                   = lengths[name]
    return known === undefined ? [] : [svg.el('g', { class: paint.tone(name) }, [
      ...marked,
      ...marks.dimension({ from, known, to, x }),
      named(name, name === 'z' ? x + letter : x - letter, from, to)
    ])]
  }

  return {
    box   : whole(chain),
    label : 'A satellite above a stretch of water and a sensor on a dock, with the water’s height '
          + 'and the sensor’s reading stacked beside the dashed height the two of them add up to',
    marks : [
      ...recorder.staff(datum, chain),
      ...orbit ? [marks.craft(orbit)] : [],
      svg.el('path', { class: paint.of('sea'), d: body }),
      ...orbit ? marks.swath(orbit, sea, schemas.BEAM) : [],
      svg.el('path', { class: paint.of('trace'), d: svg.trail(surface) }),
      ...marks.gauge({ deck: chain.deck, post: false, reach: width - sensor, water, x: sensor }),
      svg.el('path', { class: paint.of('datum'), d: svg.level(datum, shore, width) }),
      ...LENGTH_ORDER.flatMap(drawn)
    ]
  }
}

/**
 * The water across `box`, its surface traced by `sea` at every `step` of the
 * box's width and washed beneath that trace.
 */
export function seaIn([, , across, down]: svg.Box, sea: (x: number) => number, step: number): string[] {
  const surface = svg.trail(svg.sampled(0, across, step, sea))
  return [
    svg.el('path', { class: paint.of('sea'), d: `${surface} V${down} H0 Z` }),
    svg.el('path', { class: paint.of('trace'), d: surface })
  ]
}
