import * as marks    from './marks.ts'
import { of }        from './paint.ts'
import * as recorder from './recorder.ts'
import {
  DECK,
  FACE,
  type Frame,
  ZERO,
  arrow,
  columnAt,
  frameAt,
  readings,
  solveAt
} from './strip.ts'
import * as svg      from './svg.ts'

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
function resting(sea: recorder.Sea, spec: recorder.Plate): Frame {
  const holding = readings(sea)
  let was       = 0
  let frame     = frameAt(holding, 0, was, sea, spec)
  for (const time of svg.range(1 / 30, sea.sweep * REST, 1 / 30)) {
    frame = frameAt(holding, time, was, sea, spec)
    was   = recorder.sweptTo(time, sea)
  }
  return frame
}

/** One wash of the drawing, each stop naming the mark it is painted from. */
const wash = (
  id    : string,
  span  : readonly [number, number],
  mark  : 'cone-stop' | 'wash-stop',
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

/** Everything one place carries, which is its leg, the pin at its reading, and its beads. */
function standing(pin: Frame['pins'][number], x: number): string[] {
  return [
    ...pin.beads.map(bead => svg.el('circle', {
      class   : `${of('bead')} tm-bead`,
      cx      : svg.fmt(bead.cx),
      cy      : svg.fmt(bead.cy),
      opacity : svg.fmt(bead.shown),
      r       : svg.fmt(bead.r)
    })),
    svg.el('path', { class: `${of('shade')} tm-shade`, d: pin.leg }),
    svg.el('path', { class: `${of('leg')} tm-leg`, d: pin.leg }),
    svg.el('circle', {
      class   : `${of('halo')} tm-halo`,
      cx      : svg.fmt(x),
      cy      : svg.fmt(pin.y),
      opacity : svg.fmt(pin.shown),
      r       : svg.fmt(pin.halo)
    }),
    svg.el('circle', { class: `${of('pin')} tm-pin`, cx: svg.fmt(x), cy: svg.fmt(pin.y), r: 3.4 })
  ]
}

/** The three lengths called out beside the dock, which stand only while a reading is fresh. */
function callout(chain: Frame['chain'], column: number, solve: number): string {
  return svg.el('g', { class: 'tm-chain', opacity: svg.fmt(chain.shown) }, [
    svg.el('g', { class: 'tr-tone-satellite' }, [
      svg.el('path', { class: `${of('dotted')} tm-above`, d: chain.above }),
      svg.el('path', { class: `${of('arrow')} tm-above-at`, d: chain.aboveAt }),
      svg.el('path', { class: of('arrow'), d: arrow(column, ZERO, -1) }),
      svg.words('h', { class: `${of('serif')} tm-h`, x: svg.fmt(column - 24), y: svg.fmt(chain.letters[0]!) })
    ]),
    svg.el('g', { class: 'tr-tone-gauge' }, [
      svg.el('path', { class: `${of('dotted')} tm-below`, d: chain.below }),
      svg.el('path', { class: `${of('arrow')} tm-below-at`, d: chain.belowAt }),
      svg.el('path', { class: of('arrow'), d: arrow(column, FACE, 1) }),
      svg.words('d', { class: `${of('serif')} tm-d`, x: svg.fmt(column - 24), y: svg.fmt(chain.letters[1]!) })
    ]),
    ...marks.dimension(solve, ZERO, FACE, false),
    svg.words('z', { class: of('serif'), x: svg.fmt(solve + 24), y: svg.fmt(FACE + 33) })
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
  sea  : recorder.Sea = recorder.SEA,
  spec : recorder.Plate = recorder.PLATE
): string {
  const places   = recorder.passesAt(sea)
  const first    = resting(sea, spec)
  const column   = columnAt(sea)
  const solve    = solveAt(sea)
  const inset    = spec.inset
  const dock     = marks.gauge(sea.sensor, DECK, sea.mid, spec.width - sea.sensor, false, 'tm')

  return recorder.plate(
    'A stretch of the Maine coast where a satellite pass crosses from the left, every place its '
    + 'track comes over keeps the height of the water it measured there, and a gauge on a dock at '
    + 'the right reads the distance down to the same water, so the two together give the height of '
    + 'the sensor above the datum that nobody has surveyed',
    [
      svg.el('defs', {}, [
        // The wash is measured from the top of the plate rather than from the track above it,
        // so every coordinate the drawing declares falls inside the box it declares.
        marks.beamWash(0, sea.mid),
        wash('tr-deep', [sea.mid - 46, ZERO], 'wash-stop', [[0, 0.18], [1, 0.02]]),
        svg.el('clipPath', { id: 'tr-sky' }, [svg.el('path', { class: 'tm-sky', d: first.sky })])
      ]),
      dock[0]!,
      svg.el('path', { class: of('tick'), d: svg.ticks(svg.range(inset, spec.width - inset, 12), ZERO, 5) }),
      svg.el('path', { class: `${of('sea')} tm-body`, d: first.body, fill: 'url(#tr-deep)' }),
      svg.el('g', { class: 'tm-beam', 'clip-path': 'url(#tr-sky)', opacity: svg.fmt(first.shown) }, [
        ...first.wedges.map(d => svg.el('path', { class: `${of('swath')} tm-wedge`, d })),
        ...first.lit.map(d => svg.el('path', { class: `${of('glow')} tm-glow`, d })),
        svg.el('path', { class: `${of('track')} tm-track`, d: first.track })
      ]),
      svg.el('path', { class: `${of('trace')} tm-trace`, d: first.trace }),
      svg.el('g', { class: 'tm-lit', opacity: svg.fmt(first.shown) },
        first.lit.map(d => svg.el('path', { class: `${of('edge')} tm-edge`, d }))),
      ...first.pins.flatMap((pin, index) => standing(pin, places[index]!)),
      svg.el('path', { class: of('datum'), d: `M${svg.fmt(inset)} ${svg.fmt(ZERO)} H${svg.fmt(spec.width - inset)}` }),
      ...dock.slice(1),
      callout(first.chain, column, solve)
    ],
    spec
  )
}
