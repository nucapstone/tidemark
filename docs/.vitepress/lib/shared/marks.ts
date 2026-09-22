import { type Mark, of }            from './paint.ts'
import { ARROW, GAUGE, type Swath } from './schemas.ts'
import * as svg                     from './svg.ts'

const SENSOR = 'h20 v8 h-4 l3 8 h-18 l3 -8 h-4 Z'

export const CROWN = 16

export const beamWash = (crown: number, level: number): string =>
  wash('tr-beam', [crown, level], 'beam-stop', [[0, 0], [1, 0.22]])

export const craft = ([x, y]: svg.Point): string =>
  svg.el('g', { class: of('craft'), transform: `translate(${svg.xy([x, y])})` }, [
    svg.el('path', { d: 'M-56 0 H56' }),
    ...[-1, 1].map(side => svg.el('rect', {
      height    : 22,
      rx        : 2,
      transform : `translate(${svg.fmt(side * 56)} 0) rotate(${svg.fmt(side * 12)})`,
      width     : 5,
      x         : -2.5,
      y         : -11
    })),
    svg.el('rect', { height: 18, rx: 2.5, width: 18, x: -9, y: -9 }),
    svg.el('path', { d: 'M-4 9 L4 9 L7 15 L-7 15 Z' })
  ])

export const wash = (
  id    : string,
  span  : readonly [number, number],
  mark  : Mark,
  steps : readonly (readonly [number, number])[],
  hook  = ''
): string => svg.el('linearGradient', {
  ...(hook ? { class: hook } : {}),
  gradientUnits : 'userSpaceOnUse',
  id,
  x1            : 0,
  x2            : 0,
  y1            : svg.fmt(span[0]),
  y2            : svg.fmt(span[1])
}, steps.map(([offset, shown]) =>
  svg.el('stop', { class: of(mark), offset, 'stop-opacity': shown })))

export const arrowhead = (point: svg.Point, direction: number, { half, length } = ARROW): string =>
  `M${svg.xy(point)} l${svg.fmt(-half)} ${svg.fmt(direction * length)} h${svg.fmt(half * 2)} Z`

export const cone = (x: number, face: number, water: number, { flare, neck, past } = GAUGE.cone): string =>
  svg.polygon([[x - neck, face], [x - flare, water + past], [x + flare, water + past], [x + neck, face]])

const faceOf = (deck: number): number => deck + GAUGE.face

const scaledAbout = (center: svg.Point, share: number): string =>
  `translate(${svg.xy(center)}) scale(${share}) translate(${svg.xy([-center[0], -center[1]])})`

export function dimension({ from, known = true, to, x }: {
  from   : number
  known? : boolean
  to     : number
  x      : number
}): string[] {
  const head = (y: number, direction: number) =>
    svg.el('path', { class: of(known ? 'arrow' : 'arrow-unknown'), d: arrowhead([x, y], direction) })
  return [
    svg.el('line', {
      class : of(known ? 'known' : 'unknown'),
      x1    : x,
      x2    : x,
      y1    : from - ARROW.overrun,
      y2    : to + ARROW.overrun
    }),
    head(to, 1),
    head(from, -1)
  ]
}

/**
 * The sensor on its pier and the cone it reads down through, the one solid
 * mark in the set.
 *
 * Args:
 *   x     : Where the sensor hangs, at the pier's outboard end.
 *   deck  : The height the deck runs at.
 *   water : The height of the water the sensor reads down to.
 *   reach : How far the deck runs inboard of the sensor, which a drawing
 *     extends to its own edge so the pier reads as coming in from the shore.
 *   post  : Whether a piling drops from the deck, which a drawing showing the
 *     shore takes and a drawing of the lengths alone leaves off, since there
 *     the piling ends above the water with nothing under it.
 *
 * The cone runs past the surface and fades out there, so it dissolves into
 * the water rather than ending on a line drawn across it.
 *
 *   hook : A name the cone and its wash carry beside their own marks, which a
 *     drawing that moves them every frame addresses them by.
 */
export const gauge = ({ deck, hook = '', post = true, reach = GAUGE.reach, water, x }: {
  deck   : number
  hook?  : string
  post?  : boolean
  reach? : number
  water  : number
  x      : number
}): string[] => [
  svg.el('defs', {}, [
    wash(
      'tr-cone',
      [faceOf(deck), water + GAUGE.cone.past],
      'cone-stop',
      [[0, 0.24], [0.55, 0.11], [1, 0]],
      hook ? `${hook}-fade` : ''
    )
  ]),
  svg.el('path', { class: of('built'), d: [
    svg.level(deck, x - GAUGE.overhang, x + reach),
    ...(post ? [svg.plumb(x + GAUGE.post.at, deck + GAUGE.hang, deck + GAUGE.post.to)] : [])
  ].join(' ') }),
  svg.el('path', {
    class : hook ? `${of('cone')} ${hook}-cone` : of('cone'),
    d     : cone(x, faceOf(deck), water)
  }),
  svg.el('path', { class: of('sensor'), d: `M${svg.xy([x - 10, deck + GAUGE.hang])} ${SENSOR}` })
]

/**
 * A number beside the mark it names, on its own paper so no stroke runs under
 * the digit.
 *
 * Args:
 *   number : Which source the number stands for.
 *   at     : Where the number sits.
 *   points : The mark its leader runs to.
 *   share  : How much of the whole plate the drawing shows, which the number
 *     takes as its own scale, so it reads the same size in a detail cut close
 *     as it does in the scene that detail came from.
 */
export function pip(number: number, [x, y]: svg.Point, [toX, toY]: svg.Point, share = 1): string {
  return svg.el('g', { class: 'tr-pip' }, [
    svg.el('line', { class: of('leader'), x1: x, x2: toX, y1: y, y2: toY }),
    svg.el('circle', { class: of('leader'), cx: toX, cy: toY, r: svg.fmt(1.75 * share) }),
    svg.el('g', { transform: scaledAbout([x, y], share) }, [
      svg.el('circle', { class: of('halo'), cx: x, cy: y, r: 13 }),
      svg.el('circle', { class: of('disc'), cx: x, cy: y, r: 10.5 }),
      svg.words(String(number), { dy: '0.36em', x, y })
    ])
  ])
}

/**
 * The two stretches a swath pair lands on, either side of the gap at nadir that
 * the altimeter riding the track covers.
 *
 * Args:
 *   apex  : Where the track stands.
 *   spec  : How wide the pair opens and how far the gap at nadir runs.
 *   limit : The furthest a swath reaches, for a shore that cuts one short.
 */
export const reaches = (apex: number, spec: Swath, limit = Infinity): [number, number][] => [
  [apex - spec.nadir - spec.reach, apex - spec.nadir],
  [apex + spec.nadir, Math.min(apex + spec.nadir + spec.reach, limit)]
]

/**
 * The two swaths the satellite reads through, opening from just under the craft
 * onto the water with the gap at nadir between them, and the strip each one
 * lands on picked out along the surface. Every drawing carrying a satellite
 * draws its beam from here, so the shape reads the same wherever it appears.
 *
 * Args:
 *   at    : Where the craft sits, which the beam leaves a fixed drop below.
 *   sea   : The water's height at a place, which each swath opens down onto.
 *   spec  : How wide the pair opens and how far the nadir gap runs.
 *   limit : The furthest a swath reaches, for a shore that cuts one short.
 */
export function swath(at: svg.Point, sea: (x: number) => number, spec: Swath, limit = Infinity): string[] {
  const [apex, rise] = at
  const crown        = rise + CROWN

  return [
    svg.el('defs', {}, [beamWash(crown, sea(apex))]),
    ...reaches(apex, spec, limit).flatMap((span, side) => {
      const { edge, wedge } = swathOf(apex, crown, span, sea, side === 0 ? -1 : 1)
      return [
        svg.el('path', { class: of('swath'), d: wedge }),
        svg.el('path', { class: of('footprint'), d: svg.trail(edge) })
      ]
    })
  ]
}

/**
 * One swath's outline beside the stretch of surface it lands on, so a drawing
 * that moves the pair every frame and one that draws it once read the same
 * shape from here.
 *
 * Args:
 *   apex  : Where the track stands.
 *   crown : The height the beam leaves, a fixed drop under the craft.
 *   span  : The stretch this swath lands on.
 *   sea   : The water's height at a place.
 *   side  : Which of the pair this is, as -1 to the left or 1 to the right.
 */
export function swathOf(
  apex  : number,
  crown : number,
  [from, to]: readonly [number, number],
  sea   : (x: number) => number,
  side  : number
): { edge: svg.Point[], wedge: string } {
  const edge = svg.range(from, to, 4).map(x => [x, sea(x)] as svg.Point)
  return {
    edge,
    wedge : `M${svg.xy([apex + side * 4, crown])} ${svg.trail(edge, 'L')} Z`
  }
}
