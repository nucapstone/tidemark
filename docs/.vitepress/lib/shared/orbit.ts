import * as marks            from './marks.ts'
import { ORBIT, type Orbit } from './orbit-schemas.ts'
import { of }                from './paint.ts'
import * as svg              from './svg.ts'

/**
 * The part of a text's measured ink the numeral is centered by.
 */
export type Ink = Pick<
  TextMetrics,
  'actualBoundingBoxAscent' | 'actualBoundingBoxDescent' | 'actualBoundingBoxLeft' | 'actualBoundingBoxRight'
>

/**
 * One section's station, a numbered disc a reader chooses, with the pin a
 * reading leaves on it.
 */
const station = (at: svg.Point, index: number, name: string, { halo }: Orbit = ORBIT): string =>
  svg.el('g', {
    'aria-label'   : `${index + 1}, ${name}`,
    class          : 'tr-pip tm-orbit-station',
    'data-station' : index,
    role           : 'button',
    tabindex       : 0,
    transform      : `translate(${svg.xy(at)})`
  }, [
    svg.circle([0, 0], halo, { class: of('halo') }),
    svg.circle([0, 0], 16, { class: of('disc') }),
    marks.digit(index + 1, [0, 0]),
    svg.circle([11.5, -11.5], 4.5, { class: of('pin') })
  ])

/**
 * The radius each band's middle stands at, the inner band first.
 */
export const bands = ({ gap, swath, track }: Orbit = ORBIT): readonly [number, number] =>
  [track - gap - swath / 2, track + gap + swath / 2]

/**
 * Where the mark standing for this address sits, `here` below the middle, in
 * the empty middle no swath or craft ever passes over.
 */
export const address = ({ here, size }: Orbit = ORBIT): svg.Point => [size / 2, size / 2 + here]

/**
 * The bearing of the `index`th of `count` stations, in degrees clockwise from
 * three o'clock, spread evenly round the orbit from twelve o'clock.
 */
export const bearing = (index: number, count: number): number => -90 + index * 360 / count

/**
 * The bearing of `point` from the middle, in degrees clockwise from three
 * o'clock.
 */
export function bearingOf([x, y]: svg.Point, spec: Orbit = ORBIT): number {
  const [across, down] = middle(spec)
  return Math.atan2(y - down, x - across) / svg.DEGREE
}

/**
 * Where a text's origin stands so its measured ink, rather than its type, is
 * centered on the point `[x, y]`, since the ink of the display face's hanging
 * figures runs below the baseline as well as above it and stops inside the side
 * bearings.
 */
export const centered = (ink: Ink, [x, y]: svg.Point): svg.Point => [
  x - (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) / 2,
  y + (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2
]

/**
 * The one point every circle on the orbit is drawn round, at the middle of its
 * square.
 */
export const middle = ({ size }: Orbit = ORBIT): svg.Point => [size / 2, size / 2]

/**
 * The orbit at rest, where every circle shares the one middle: the two bands
 * the swaths cover, the wake each lap lays along them from where it began, the
 * swaths under the craft, the ground track, the 404 and the mark beneath it
 * standing for this address, a station for each of `names`, and the craft. Each
 * band and swath is a stroked circle, and a swath or a wake is that circle
 * dashed, measured in degrees round it.
 *
 * Args:
 *   names : The sections the stations stand for, in reading order.
 *   label : What a reader hears the orbit is.
 */
export function orbitPlate(names: readonly string[], label: string, spec: Orbit = ORBIT): string {
  const { numeral, sector, size, swath, track } = spec
  const [x, y] = middle(spec)
  const arc    = { fill: 'none', pathLength: 360, 'stroke-width': swath }
  const radii  = bands(spec)
  return svg.root([0, 0, size, size], { 'aria-label': label, class: 'tr tm-orbit', role: 'group' }, [
    ...radii.map(radius => svg.circle([x, y], radius, { ...arc, class: 'tm-orbit-band' })),
    ...radii.map(radius => svg.circle([x, y], radius, {
      ...arc,
      class              : 'tm-orbit-wake',
      'stroke-dasharray' : '0 360',
      transform          : rotation(resting(names.length), spec)
    })),
    svg.el('g', { class: 'tm-orbit-under' }, radii.map(radius => svg.circle([x, y], radius, {
      ...arc,
      class               : 'tm-orbit-swath',
      'stroke-dasharray'  : `${sector} ${360 - sector}`,
      // Chromium notches a dash starting where its circle closes, so this one is centered half a turn on.
      'stroke-dashoffset' : 180 + sector / 2,
      transform           : rotation(180, spec)
    }))),
    svg.circle([x, y], track, { class: of('track') }),
    svg.words('404', {
      class         : 'tm-orbit-numeral',
      dy            : '0.3em',
      'font-size'   : numeral,
      'text-anchor' : 'middle',
      x             : x,
      y             : y
    }),
    svg.el('g', { class: 'tm-orbit-here' }, [
      svg.circle(address(spec), spec.mark, { class: 'tm-orbit-here-ring', pathLength: 24 }),
      svg.circle(address(spec), 2.5, { class: 'tm-orbit-here-dot' })
    ]),
    svg.el('g', { class: 'tm-orbit-rings' }),
    ...stations(names.length, spec).map((point, index) => station(point, index, names[index]!, spec)),
    svg.el('g', { class: 'tm-orbit-craft' }, [marks.craft(pointAt(0, track, spec))])
  ])
}

/**
 * The point standing `radius` from the middle at `degrees`, clockwise from
 * three o'clock.
 */
export function pointAt(degrees: number, radius: number, spec: Orbit = ORBIT): svg.Point {
  const [x, y] = middle(spec)
  return [x + radius * Math.cos(degrees * svg.DEGREE), y + radius * Math.sin(degrees * svg.DEGREE)]
}

/**
 * The station the swaths reach with the craft at `angle`, where one of `count`
 * stands inside the sector under the craft.
 */
export const readAt = (angle: number, count: number, { sector }: Orbit = ORBIT): number | null =>
  Array.from({ length: count }, (_, at) => at)
    .find(at => Math.abs(turned(bearing(at, count) - angle)) < sector / 2) ?? null

/**
 * The bearing the craft rests at and every lap ends on, halfway between the
 * last of `count` stations and the first, where no station stands.
 */
export const resting = (count: number): number => bearing(-0.5, count)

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
  return Array.from({ length: count }, (_, index) => pointAt(bearing(index, count), radii[index % 2]!, spec))
}

/**
 * `degrees` brought into the turn that runs from -180 up to 180.
 */
export const turned = (degrees: number): number => ((degrees % 360) + 540) % 360 - 180
