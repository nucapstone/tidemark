import * as marks            from './marks.ts'
import { of }                from './paint.ts'
import * as recorder         from './recorder.ts'
import * as schemas          from './schemas.ts'
import { STRIP, type Strip } from './strip-schemas.ts'
import * as strip            from './strip.ts'
import * as svg              from './svg.ts'

/**
 * How far through a crossing the drawing is emitted at, which is the moment the pass
 * stands over the gauge with the pair beside it, since that is the one frame a reader
 * who asks for reduced motion keeps and the one a thumbnail catches.
 */
const REST = 0.83

/**
 * The frame the drawing is emitted at, reached by advancing a whole crossing so each
 * place took its reading as the track came over it rather than all of them at once.
 */
const resting = (sea: schemas.Sea, spec: schemas.Plate): strip.Frame =>
  svg.range(0, sea.sweep * REST, 1 / 30).map(strip.sweeping(sea, spec)).at(-1)!

function standing(pin: strip.Frame['pins'][number], x: number, { pin: radius } = STRIP): string[] {
  return [
    ...pin.beads.map(bead => svg.el('circle', {
      class   : `${of('bead')} tm-bead`,
      cx      : bead.cx,
      cy      : bead.cy,
      opacity : bead.shown,
      r       : bead.r
    })),
    svg.el('path', { class: `${of('shade')} tm-shade`, d: pin.leg }),
    svg.el('path', { class: `${of('leg')} tm-leg`, d: pin.leg }),
    svg.el('circle', { class: `${of('halo')} tm-halo`, cx: x, cy: pin.y, opacity: pin.shown, r: pin.halo }),
    svg.el('circle', { class: `${of('pin')} tm-pin`, cx: x, cy: pin.y, r: radius })
  ]
}

/**
 * The two lengths a gauge's reading is the sum of, each drawn in the tone of
 * what measures it, with the unknown dimensioned beside them.
 */
function callout(
  chain                  : strip.Frame['chain'],
  column                 : number,
  solve                  : number,
  { face, letter, zero } : Strip = STRIP
): string {
  const legs = [
    { end: zero, name: 'h', side: 'above', tone: 'satellite', turn: -1 },
    { end: face, name: 'd', side: 'below', tone: 'gauge',     turn: 1  }
  ] as const

  return svg.el('g', { class: 'tm-chain', opacity: chain.shown }, [
    ...legs.map((leg, index) => svg.el('g', { class: `tr-tone-${leg.tone}` }, [
      svg.el('path', { class: `${of('dotted')} tm-${leg.side}`, d: chain[leg.side] }),
      svg.el('path', { class: `${of('arrow')} tm-${leg.side}-at`, d: chain[`${leg.side}At`] }),
      svg.el('path', { class: of('arrow'), d: marks.arrowhead([column, leg.end], leg.turn) }),
      svg.words(leg.name, {
        class : `${of('serif')} tm-${leg.name}`,
        x     : column - letter.aside,
        y     : chain.letters[index]!
      })
    ])),
    ...marks.dimension({ from: zero, known: false, to: face, x: solve }),
    svg.words('z', { class: of('serif'), x: solve + letter.aside, y: face + letter.below })
  ])
}

/**
 * The splash page's strip. The water runs left to right and shallows as it
 * goes, a pass crosses above it and records the height of the water at every
 * place its track comes over, and a gauge on a dock at the right reads its own
 * distance down to the same water. Where the two line up the sum stands beside
 * them, for as long as the reading is fresh.
 *
 * The drawing is emitted at rest with every reading already on it, and
 * `frameAt` supplies each value that moves, so a reader who asks for reduced
 * motion keeps the resting frame.
 */
export function heroStrip(
  sea  : schemas.Sea = schemas.SEA,
  spec : schemas.Plate = schemas.PLATE
): string {
  const { deck, zero } = STRIP
  const places         = recorder.passesAt(sea)
  const first          = resting(sea, spec)
  const inset          = spec.inset
  const ticks          = svg.ticks(svg.range(inset, spec.width - inset, 12), zero, 5)
  const dock           = marks.gauge({
    deck,
    hook  : 'tm',
    post  : false,
    reach : spec.width - sea.sensor,
    water : sea.mid,
    x     : sea.sensor
  })

  return recorder.plate(
    'A stretch of the Maine coast where a satellite pass crosses from the left, every place its '
    + 'track comes over keeps the height of the water it measured there, and a gauge on a dock at '
    + 'the right reads the distance down to the same water, so the two together give the height of '
    + 'the sensor above the datum that nobody has surveyed',
    [
      svg.el('defs', {}, [
        marks.beamWash(0, sea.mid),
        marks.wash('tr-deep', [sea.mid - 46, zero], 'wash-stop', [[0, 0.18], [1, 0.02]]),
        svg.el('clipPath', { id: 'tr-sky' }, [svg.el('path', { class: 'tm-sky', d: first.sky })])
      ]),
      dock[0]!,
      svg.el('path', { class: of('tick'), d: ticks }),
      svg.el('path', { class: `${of('sea')} tm-body`, d: first.body, fill: 'url(#tr-deep)' }),
      svg.el('g', { class: 'tm-beam', 'clip-path': 'url(#tr-sky)', opacity: first.shown }, [
        ...first.wedges.map(d => svg.el('path', { class: `${of('swath')} tm-wedge`, d })),
        ...first.lit.map(d => svg.el('path', { class: `${of('glow')} tm-glow`, d })),
        svg.el('path', { class: `${of('track')} tm-track`, d: first.track })
      ]),
      svg.el('path', { class: `${of('trace')} tm-trace`, d: first.trace }),
      svg.el('g', { class: 'tm-lit', opacity: first.shown },
        first.lit.map(d => svg.el('path', { class: `${of('edge')} tm-edge`, d }))),
      ...first.pins.flatMap((pin, index) => standing(pin, places[index]!)),
      svg.el('path', { class: of('datum'), d: svg.level(zero, inset, spec.width - inset) }),
      ...dock.slice(1),
      callout(first.chain, strip.columnAt(sea), strip.solveAt(sea))
    ],
    spec
  )
}
