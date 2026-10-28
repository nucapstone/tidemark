import { bearing, resting }  from './circuit.ts'
import * as marks            from '../drawing/marks.ts'
import { ORBIT, type Orbit } from './schemas.ts'
import { of }                from '../drawing/paint.ts'
import * as svg              from '../drawing/svg.ts'

/**
 * The parts of the orbit the page turns and rings, which the drawing writes
 * each under and the page finds it by.
 */
const HOOKS = ['craft', 'rings', 'under'] as const

export type Hook = (typeof HOOKS)[number]

/**
 * The one point every circle on the orbit is drawn round, at the middle of its
 * square.
 */
const middle = ({ size }: Orbit): svg.Point => [size / 2, size / 2]

/**
 * Where the 404's origin stands so its ink, rather than its type, is centered
 * on the middle, since the ink of the display face's hanging figures runs below
 * the baseline as well as above it and stops inside the side bearings.
 */
function inked(spec: Orbit): svg.Point {
  const [x, y]                           = middle(spec)
  const { ascent, descent, left, right } = spec.ink
  return [x - (right - left) / 2, y + (ascent - descent) / 2]
}

/**
 * One section's station, a numbered disc a reader chooses, with the pin a
 * reading leaves on it.
 */
const station = (at: svg.Point, index: number, name: string, { halo }: Orbit): string =>
  svg.el('g', {
    'aria-label'   : `${index + 1}, ${name}`,
    class          : 'tr-pip tm-orbit-station',
    'data-station' : index,
    role           : 'button',
    tabindex       : 0,
    transform      : `translate(${svg.xy(at)})`
  }, [
    ...marks.face(index + 1, [0, 0], 16, halo),
    svg.circle([11.5, -11.5], 4.5, { class: of('pin') })
  ])

/**
 * Where the mark standing for this address sits, `here` below the middle, in
 * the empty middle no swath or craft ever passes over.
 */
export const address = ({ here, size }: Orbit = ORBIT): svg.Point => [size / 2, size / 2 + here]

/**
 * The radius each band's middle stands at, the inner band first.
 */
export const bands = ({ gap, swath, track }: Orbit = ORBIT): readonly [number, number] =>
  [track - gap - swath / 2, track + gap + swath / 2]

export const hook = (name: Hook): string => `tm-orbit-${name}`

/**
 * The ring each lap's miss draws in on the mark standing for this address, from
 * as near as the inner band's edge comes to it.
 */
export const miss = (spec: Orbit = ORBIT): string =>
  svg.circle(address(spec), bands(spec)[0] - spec.swath / 2 - spec.here, { class: 'tm-orbit-miss' })

/**
 * The orbit at rest, where every circle shares the one middle: the two bands
 * the swaths cover, the swaths under the craft, the ground track, the 404 and
 * the mark beneath it standing for this address, a station for each of `names`,
 * and the craft, turned with its swaths to the gap it rests in. Each band and
 * swath is a stroked circle, and a swath is that circle dashed, measured in
 * degrees round it.
 *
 * Args:
 *   names : The sections the stations stand for, in reading order.
 *   label : What a reader hears the orbit is.
 */
export function orbitPlate(names: readonly string[], label: string, spec: Orbit = ORBIT): string {
  const { numeral, sector, size, swath, track } = spec
  const [x, y]         = middle(spec)
  const [across, down] = inked(spec)
  const arc            = { fill: 'none', pathLength: 360, 'stroke-width': swath }
  const radii          = bands(spec)
  const rest           = rotation(resting(names.length), spec)
  return svg.root([0, 0, size, size], { 'aria-label': label, class: 'tr', role: 'group' }, [
    ...radii.map(radius => svg.circle([x, y], radius, { ...arc, class: 'tm-orbit-band' })),
    svg.el('g', { class: hook('under'), transform: rest }, radii.map(radius => svg.circle([x, y], radius, {
      ...arc,
      class               : 'tm-orbit-swath',
      'stroke-dasharray'  : `${sector} ${360 - sector}`,
      // Chromium notches a dash starting where its circle closes, so this one is centered half a turn on.
      'stroke-dashoffset' : 180 + sector / 2,
      transform           : rotation(180, spec)
    }))),
    svg.circle([x, y], track, { class: of('track') }),
    svg.words('404', {
      class       : 'tm-orbit-numeral',
      'font-size' : numeral,
      x           : svg.fixed(across, 2),
      y           : svg.fixed(down, 2)
    }),
    svg.circle(address(spec), spec.mark, { class: 'tm-orbit-here-ring', pathLength: 24 }),
    svg.circle(address(spec), 2.5, { class: 'tm-orbit-here-dot' }),
    svg.el('g', { class: hook('rings') }),
    ...stations(names.length, spec).map((point, index) => station(point, index, names[index]!, spec)),
    svg.el('g', { class: hook('craft'), transform: rest }, [marks.craft([x + track, y])])
  ])
}

/**
 * The ring a reading spreads out from, round the halo of station `index` of
 * `count`.
 */
export const pulse = (index: number, count: number, spec: Orbit = ORBIT): string =>
  svg.circle(stations(count, spec)[index]!, spec.halo, { class: 'tm-orbit-pulse' })

/**
 * The turn of `degrees` about the middle, as a transform writes it.
 */
export const rotation = (degrees: number, spec: Orbit = ORBIT): string =>
  `rotate(${svg.fixed(degrees, 2)} ${svg.xy(middle(spec))})`

/**
 * Where each of `count` stations stands, alternating between the inner band and
 * the outer one.
 */
export function stations(count: number, spec: Orbit = ORBIT): svg.Point[] {
  const radii = bands(spec)
  return Array.from({ length: count }, (_, index) =>
    svg.polar(middle(spec), radii[index % 2]!, bearing(index, count)))
}
