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

/**
 * A length's letter, set beside the middle of the length it names.
 */
const named = (name: string, x: number, from: number, to: number): string =>
  svg.words(name, { class: paint.of('serif'), dy: '0.32em', x, y: (from + to) / 2 })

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
    box   : [0, 0, chain.width, chain.height],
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
