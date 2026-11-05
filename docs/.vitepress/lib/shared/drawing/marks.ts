import * as svg from '@tidemark/kit/drawing'

import * as paint            from './paint.ts'
import * as schemas          from './schemas.ts'
import { STRIP, type Strip } from '../front/strip/schemas.ts'

export type Swatch = paint.Length | 'band' | 'bench' | 'gauge' | 'pass' | 'place'

export const CROWN    = 16
const SENSOR          = 'h20 v8 h-4 l3 8 h-18 l3 -8 h-4 Z'
const SWATCH: svg.Box = [0, 0, 30, 32]

const called = (length: paint.Length): string =>
  svg.el('g', { class: paint.tone(length) }, dimension({ from: 31, line: 'dotted', to: 1, x: 15 }))

const scaledAbout = ([x, y]: svg.Point, share: number): string =>
  `translate(${svg.xy([x, y])}) scale(${svg.fixed(share, 4)}) translate(${svg.xy([-x, -y])})`

/**
 * A gradient running down `span`, each step an offset along it beside how much
 * of the mark's color shows there.
 *
 * Args:
 *   hook: A name the gradient carries for a drawing that moves it every frame.
 */
const wash = ({ id, mark, span, steps, hook = '' }: {
  id    : string
  mark  : paint.Mark
  span  : readonly [number, number]
  steps : readonly (readonly [number, number])[]
  hook? : string
}): string => svg.el('linearGradient', {
  ...(hook ? { class: hook } : {}),
  gradientUnits : 'userSpaceOnUse',
  id            : id,
  x1            : 0,
  x2            : 0,
  y1            : span[0],
  y2            : span[1]
}, steps.map(([offset, shown]) =>
  svg.el('stop', { class: paint.of(mark), offset, 'stop-opacity': shown })))

export function arrowhead([x, y]: svg.Point, direction: number, { half, length } = schemas.ARROW): string {
  const foot = y + direction * length
  return svg.polygon([[x, y], [x - half, foot], [x + half, foot]])
}

export const beamWash = (crown: number, level: number): string =>
  wash({ id: paint.GRADIENTS.beam, mark: 'beam-stop', span: [crown, level], steps: [[0, 0], [1, 0.2]] })

export function cone(x: number, face: number, water: number, spec: schemas.Gauge = schemas.GAUGE): string {
  const { flare, neck } = spec.cone
  const foot            = schemas.footOf(water, spec)
  return svg.polygon([[x - neck, face], [x - flare, foot], [x + flare, foot], [x + neck, face]])
}

export const craft = ([x, y]: svg.Point): string =>
  svg.el('g', { class: paint.of('craft'), transform: `translate(${svg.xy([x, y])})` }, [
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

/**
 * The wash the strip's water deepens through, from over its middle down to the
 * datum.
 */
export const depthWash = (middle: number, { wash: { above, stops }, zero }: Strip = STRIP): string =>
  wash({ id: paint.GRADIENTS.depth, mark: 'wash-stop', span: [middle - above, zero], steps: stops })

/**
 * A length drawn between two heights, its line stopping short of the heads at
 * either end.
 *
 * Args:
 *   known : Whether a source measures the length, which is drawn solid where
 *     one does and dashed where none does.
 *   line  : The mark the line takes, where it departs from what `known` gives.
 */
export function dimension({ from, known = true, line = known ? 'known' : 'unknown', to, x }: {
  from   : number
  to     : number
  x      : number
  known? : boolean
  line?  : 'dotted' | 'known' | 'unknown'
}): string[] {
  const { overrun } = schemas.ARROW
  const head        = (y: number, direction: number) =>
    svg.el('path', { class: paint.of(known ? 'arrow' : 'arrow-unknown'), d: arrowhead([x, y], direction) })
  return [
    svg.el('line', { class: paint.of(line), x1: x, x2: x, y1: from - overrun, y2: to + overrun }),
    head(to, 1),
    head(from, -1)
  ]
}

/**
 * A numbered disc standing at `at`, its digit set on the middle of a disc
 * `disc` from its middle to its rim, over a halo `halo` from its middle that
 * parts it from whatever it stands on.
 */
export const face = (number: number, at: svg.Point, disc: number, halo: number): string[] => [
  svg.circle(at, halo, { class: paint.of('halo') }),
  svg.circle(at, disc, { class: paint.of('disc') }),
  svg.words(String(number), { dy: '0.36em', x: at[0], y: at[1] })
]

/**
 * The sensor on its pier and the cone it reads down through, which runs past
 * the surface and fades out there.
 *
 * Args:
 *   reach : How far the deck runs inboard of the sensor.
 *   hook  : A name the cone and its wash carry for a drawing that moves them
 *     every frame.
 *   post  : Whether a piling drops from the deck, which a drawing of the
 *     lengths alone leaves off.
 */
export function gauge({ deck, reach, water, x, hook = '', post = true }: {
  deck  : number
  reach : number
  water : number
  x     : number
  hook? : string
  post? : boolean
}): string[] {
  const { hang, overhang, post: piling } = schemas.GAUGE
  const fade                             = wash({
    hook  : hook ? `${hook}-fade` : '',
    id    : paint.GRADIENTS.cone,
    mark  : 'cone-stop',
    span  : [schemas.faceOf(deck), schemas.footOf(water)],
    steps : [[0, 0.2], [0.6, 0.1], [1, 0]]
  })
  const built = [
    svg.level(deck, x - overhang, x + reach),
    ...(post ? [svg.plumb(x + piling.at, deck + hang, deck + piling.to)] : [])
  ]
  return [
    svg.el('defs', {}, [fade]),
    svg.el('path', { class: paint.of('built'), d: built.join(' ') }),
    svg.el('path', {
      class : hook ? `${paint.of('cone')} ${hook}-cone` : paint.of('cone'),
      d     : cone(x, schemas.faceOf(deck), water),
      fill  : paint.filled('cone')
    }),
    svg.el('path', { class: paint.of('sensor'), d: `M${svg.xy([x - 10, deck + hang])} ${SENSOR}` })
  ]
}

/**
 * The swatch a key sets beside its words, drawn from the very mark it names, so
 * a reader matches it against the drawing rather than against a shape built
 * again in CSS. A length's swatch goes by the length's own letter.
 */
export function key(mark: Swatch): string {
  const [, , across, down]                          = SWATCH
  const swatches: Record<Swatch, readonly string[]> = {
    d : [called('d')],
    h : [called('h')],
    z : dimension({ from: 31, known: false, to: 1, x: 15 }),

    band: [
      svg.el('rect', { class: paint.of('band'), height: 8, width: 18, x: 6, y: 1 }),
      svg.el('g', { class: paint.tone('z') }, dimension({ from: 31, to: 5, x: 15 }))
    ],

    bench: [
      svg.el('path', { class: paint.of('bench-line'), d: svg.level(20, 1, 29) }),
      svg.el('path', { class: paint.of('bench'), d: svg.polygon([[15, 11], [7.8, 23.8], [22.2, 23.8]]) })
    ],

    gauge: [
      svg.el('path', { class: paint.of('built'), d: svg.level(6, 1, 29) }),
      svg.el('path', { class: paint.of('sensor'), d: `M${svg.xy([5, 8])} ${SENSOR}` })
    ],

    pass: [
      svg.el('path', { class: paint.of('track'), d: svg.plumb(15, 3, 19) }),
      svg.el('path', { class: paint.of('edge'), d: svg.level(22, 2, 11) }),
      svg.el('path', { class: paint.of('edge'), d: svg.level(22, 19, 28) })
    ],

    place: [
      // The leg is near white, so the swatch carries the water it stands in or it reads as a gap.
      svg.el('rect', { class: paint.of('sea'), height: 19, width: 30, x: 0, y: 9 }),
      svg.el('path', { class: paint.of('datum'), d: svg.level(28, 1, 29) }),
      svg.el('path', { class: paint.of('shade'), d: svg.plumb(15, 28, 9) }),
      svg.el('path', { class: paint.of('leg'), d: svg.plumb(15, 28, 9) }),
      svg.circle([15, 9], STRIP.pin, { class: paint.of('pin') })
    ]
  }
  const named = { 'aria-hidden': 'true', class: `tr ${paint.of('key')}`, height: down, width: across }
  return svg.root(SWATCH, named, swatches[mark])
}

/**
 * A number beside the mark it names, on its own paper so no stroke runs under
 * the digit.
 *
 * Args:
 *   number : Which source the number stands for.
 *   at     : Where the number sits.
 *   to     : The mark its leader runs to.
 *   share  : How much of the whole plate the drawing shows, which the number
 *     takes as its own scale, so it reads the same size in a detail cut close
 *     as it does in the scene that detail came from. The face inside that
 *     scale is a group of its own, which the page grows about its center where
 *     the plate is drawn too small to read the digit.
 */
export function pip(number: number, at: svg.Point, to: svg.Point, share = 1): string {
  return svg.el('g', { class: 'tr-pip' }, [
    ...(['lead-edge', 'lead'] as const).flatMap(mark => [
      svg.el('line', { class: paint.of(mark), x1: at[0], x2: to[0], y1: at[1], y2: to[1] }),
      svg.circle(to, 1.25 * share, { class: paint.of(mark) })
    ]),
    svg.el('g', { transform: scaledAbout(at, share) }, [
      svg.el('g', { class: 'tm-pip-face' }, face(number, at, 10.5, 13))
    ])
  ])
}

/**
 * The two swaths the satellite reads through, opening from just under the craft
 * onto the water with the gap at nadir between them, and the strip each one
 * lands on.
 *
 * Args:
 *   at    : Where the craft sits, which the beam leaves a fixed drop below.
 *   limit : The furthest a swath reaches, for a shore that cuts one short.
 */
export function swath(
  at    : svg.Point,
  sea   : (x: number) => number,
  spec  : schemas.Swath,
  limit : number = Infinity
): string[] {
  const [apex, rise] = at
  const crown        = rise + CROWN
  return [
    svg.el('defs', {}, [beamWash(crown, sea(apex))]),
    ...swaths(apex, crown, spec, sea, limit).flatMap(({ edge, wedge }) => [
      svg.el('path', { class: paint.of('swath'), d: wedge, fill: paint.filled('beam') }),
      svg.el('path', { class: paint.of('footprint'), d: svg.trail(edge) })
    ])
  ]
}

/**
 * The outline of each swath of a pair beside the stretch of surface it lands
 * on, either side of the gap at nadir, so a drawing that moves the pair every
 * frame and one that draws it once read the same shape from here.
 *
 * Args:
 *   crown : The height the beam leaves, a fixed drop under the craft.
 *   limit : The furthest a swath reaches, for a shore that cuts one short.
 */
export function swaths(
  apex  : number,
  crown : number,
  spec  : schemas.Swath,
  sea   : (x: number) => number,
  limit : number = Infinity
): { edge: svg.Point[], wedge: string }[] {
  const { nadir, reach } = spec
  const spans            = [
    [-1, apex - nadir - reach, apex - nadir],
    [1, apex + nadir, Math.min(apex + nadir + reach, limit)]
  ] as const
  return spans.map(([side, from, to]) => {
    const edge = svg.sampled(from, to, 4, sea)
    return { edge, wedge: svg.polygon([[apex + side * 4, crown], ...edge]) }
  })
}

/**
 * The line that carries a height out from the sensor to the length dimensioned
 * at `x`.
 */
export const witness = (sensor: number, x: number, y: number): string => svg.el('line', {
  class : paint.of('witness'),
  x1    : sensor + schemas.GAUGE.overhang,
  x2    : x + schemas.ARROW.overrun,
  y1    : y,
  y2    : y
})
