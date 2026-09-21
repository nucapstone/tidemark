import { of }   from './paint.ts'
import * as svg from './svg.ts'

/** How far the satellite's pair of swaths opens, and how wide the gap at nadir runs. */
export interface Swath {
  nadir : number
  reach : number
}

/** The narrower pair the chain carries, whose water runs only as far as that drawing does. */
export const BEAM: Swath = { nadir: 34, reach: 86 }

/** The satellite by the shape it is known for, a mast with a reflector at each end. */
export const craft = ([x, y]: svg.Point): string =>
  svg.el('g', { class: of('craft'), transform: `translate(${svg.fmt(x)} ${svg.fmt(y)})` }, [
    svg.el('path', { d: 'M-56 0 H56' }),
    ...[-1, 1].map(side => svg.el('rect', {
      height: 22, rx: 2, transform: `translate(${svg.fmt(side * 56)} 0) rotate(${svg.fmt(side * 12)})`, width: 5, x: -2.5, y: -11
    })),
    svg.el('rect', { height: 18, rx: 2.5, width: 18, x: -9, y: -9 }),
    svg.el('path', { d: 'M-4 9 L4 9 L7 15 L-7 15 Z' })
  ])

/** A dimension line, solid where the length is measured and dashed where it is the unknown. */
export function dimension(x: number, from: number, to: number, known = true): string[] {
  const head = (y: number, direction: number) =>
    svg.el('path', { class: of('arrow'), d: `M${svg.fmt(x)} ${svg.fmt(y)} l-2.6 ${svg.fmt(direction * 9)} h5.2 Z` })
  return [
    svg.el('line', { class: of(known ? 'known' : 'unknown'), x1: x, x2: x, y1: from - 7, y2: to + 7 }),
    head(to, 1),
    head(from, -1)
  ]
}

/** How far under the craft the beam starts, which keeps it clear of the body and the mast. */
const CROWN = 16

/** The sensor on its pier and the cone it reads down through, the one solid mark in the set. */
export const gauge = (x: number, deck: number, water: number): string[] => [
  svg.el('path', { class: of('built'), d: `M${svg.fmt(x - 12)} ${svg.fmt(deck)} H${svg.fmt(x + 154)} M${svg.fmt(x + 62)} ${svg.fmt(deck + 5)} V${svg.fmt(deck + 96)}` }),
  svg.el('path', { class: of('cone'), d: `M${svg.fmt(x - 4)} ${svg.fmt(deck + 21)} L${svg.fmt(x - 8)} ${svg.fmt(water - 1)} H${svg.fmt(x + 8)} L${svg.fmt(x + 4)} ${svg.fmt(deck + 21)} Z` }),
  svg.el('path', { class: of('sensor'), d: `M${svg.fmt(x - 10)} ${svg.fmt(deck + 5)} h20 v8 h-4 l3 8 h-18 l3 -8 h-4 Z` })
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
  // The leader keeps its full length whatever the number is scaled to, so it still reaches the mark.
  return svg.el('g', { class: 'tr-pip' }, [
    svg.el('line', { class: of('leader'), x1: x, x2: toX, y1: y, y2: toY }),
    svg.el('circle', { class: of('leader'), cx: toX, cy: toY, r: svg.fmt(1.75 * share) }),
    svg.el('g', { transform: `translate(${svg.fmt(x)} ${svg.fmt(y)}) scale(${share}) translate(${svg.fmt(-x)} ${svg.fmt(-y)})` }, [
      svg.el('circle', { class: of('halo'), cx: x, cy: y, r: 13 }),
      svg.el('circle', { class: of('disc'), cx: x, cy: y, r: 10.5 }),
      svg.words(String(number), { dy: '0.36em', x, y })
    ])
  ])
}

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
  const spans = [
    [apex - spec.nadir - spec.reach, apex - spec.nadir],
    [apex + spec.nadir, Math.min(apex + spec.nadir + spec.reach, limit)]
  ] as const

  return [
    svg.el('defs', {}, [
      svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id: 'tr-beam', x1: 0, x2: 0, y1: svg.fmt(crown), y2: svg.fmt(sea(apex)) }, [
        svg.el('stop', { class: of('beam-stop'), offset: 0, 'stop-opacity': 0 }),
        svg.el('stop', { class: of('beam-stop'), offset: 1, 'stop-opacity': 0.22 })
      ])
    ]),
    ...spans.flatMap(([from, to], side) => {
      const edge = svg.range(from, to, 4).map(x => [x, sea(x)] as svg.Point)
      return [
        svg.el('path', { class: of('swath'), d: `M${svg.fmt(apex + (side === 0 ? -4 : 4))} ${svg.fmt(crown)} L${svg.fmt(from)} ${svg.fmt(sea(from))} ${svg.trail(edge).replace('M', 'L')} Z` }),
        svg.el('path', { class: of('footprint'), d: svg.trail(edge) })
      ]
    })
  ]
}
