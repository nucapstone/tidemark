import * as svg from '@tidemark/kit/drawing'

import * as marks        from '../../drawing/marks.ts'
import * as paint        from '../../drawing/paint.ts'
import * as recorder     from '../../drawing/recorder.ts'
import * as schemas      from '../../drawing/schemas.ts'
import { carved }        from './lanterns.ts'
import * as stripSchemas from './schemas.ts'
import * as strip        from './strip.ts'

/**
 * How far through a crossing the drawing is emitted at, which is the moment the
 * pass stands over the gauge with the pair beside it, since that is the one
 * frame a reader who asks for reduced motion keeps and a thumbnail catches.
 */
const REST = 0.83

/**
 * The two lengths a gauge's reading is the sum of, each drawn in the tone of
 * what measures it, with the unknown dimensioned beside them.
 */
function callout(
  chain  : strip.Frame['chain'],
  sea    : stripSchemas.Sea,
  layout : stripSchemas.Strip = stripSchemas.STRIP
): string {
  const { face, letter, zero } = layout
  const [column, solve]        = [strip.columnAt(sea), strip.solveAt(sea, layout)]

  const legs = [
    { end: zero, name: 'h', side: 'above', turn: -1 },
    { end: face, name: 'd', side: 'below', turn: 1  }
  ] as const

  return svg.el('g', { class: strip.hook('chain'), opacity: paint.opacityOf(chain.shown, 1) }, [
    ...legs.map((leg, index) => svg.el('g', { class: paint.tone(leg.name), ...answering([leg.name]) }, [
      svg.el('path', { class: marked('dotted', leg.side), d: chain[leg.side] }),
      svg.el('path', { class: marked('arrow', `${leg.side}-at`), d: chain[`${leg.side}At`] }),
      svg.el('path', { class: paint.of('arrow'), d: marks.arrowhead([column, leg.end], leg.turn) }),
      svg.words(leg.name, {
        class : marked('serif', leg.name),
        x     : column - letter.aside,
        y     : chain.letters[index]!
      })
    ])),
    svg.el('g', { class: paint.tone('z'), ...answering(['z']) }, [
      ...marks.dimension({ from: zero, known: false, to: face, x: solve }),
      svg.words('z', { class: paint.of('serif'), x: solve + letter.aside, y: face + letter.below })
    ])
  ])
}

/**
 * The pass's swaths, the glow along each, and its track, clipped to the sky
 * and gathered under the pass's entry.
 */
const beamOf = (first: strip.Frame): string =>
  svg.el('g', {
    'class'     : strip.hook('beam'),
    'clip-path' : 'url(#tr-sky)',
    'opacity'   : paint.opacityOf(first.shown, 1)
  }, [
    gathered(['pass'], [
      ...first.wedges.map(d =>
        svg.el('path', { class: marked('swath', 'wedge'), d, fill: paint.filled('beam') })),
      ...first.lit.map(d => svg.el('path', { class: marked('glow', 'glow'), d })),
      svg.el('path', { class: marked('track', 'track'), d: first.track })
    ])
  ])

/**
 * The attribute naming the entries of the strip's key a group's marks answer
 * to, which the key reads to light them.
 */
const answering = (entries: readonly strip.KeyEntry[]): { 'data-entry': string } =>
  ({ 'data-entry': entries.join(' ') })

/**
 * The marks one run of the plate draws for the same entries, gathered in a
 * group of their own, so the key dims or lights the group while the page that
 * animates the strip still writes each mark's own opacity.
 */
const gathered = (entries: readonly strip.KeyEntry[], drawn: readonly string[]): string =>
  svg.el('g', answering(entries), drawn)

/**
 * A mark's paint beside the name the page that animates it finds it by.
 */
const marked = (mark: paint.Mark, name: strip.Hook): string => `${paint.of(mark)} ${strip.hook(name)}`

/**
 * The frame the drawing is emitted at, reached by advancing a whole crossing so
 * each place took its reading as the track came over it. Only the last moment
 * is drawn.
 */
function resting(sea: stripSchemas.Sea, spec: schemas.Plate, layout: stripSchemas.Strip): strip.Frame {
  const held  = strip.readings(sea)
  const times = svg.range(0, sea.sweep * REST, 1 / 30)
  const was   = times.slice(0, -1).reduce((stood, time) => strip.advance(held, time, stood, sea), 0)
  return strip.frameAt(held, times.at(-1)!, was, sea, spec, layout)
}

function standing(
  pin             : strip.Frame['pins'][number],
  x               : number,
  { pin: radius } : stripSchemas.Strip = stripSchemas.STRIP
): string[] {
  return [
    ...pin.beads.map(bead =>
      svg.circle([bead.cx, bead.cy], bead.r, { class: marked('bead', 'bead'), opacity: bead.shown })),
    svg.el('path', { class: marked('shade', 'shade'), d: pin.leg }),
    svg.el('path', { class: marked('leg', 'leg'), d: pin.leg }),
    svg.circle([x, pin.y], pin.halo, { class: marked('ring', 'halo'), opacity: pin.shown }),
    svg.circle([x, pin.y], radius, { class: marked('pin', 'pin') })
  ]
}

/**
 * The splash page's strip. A pass crosses above water that shallows toward a
 * gauge on a dock, recording the water's height at every place its track comes
 * over, and the sum stands beside the gauge while the reading is fresh.
 */
export function heroStrip(
  sea    : stripSchemas.Sea   = stripSchemas.SEA,
  spec   : schemas.Plate      = schemas.PLATE,
  layout : stripSchemas.Strip = stripSchemas.STRIP
): string {
  const { deck, zero }   = layout
  const { inset, width } = spec
  const first            = resting(sea, spec, layout)
  const places           = recorder.passesAt(sea)

  const [defs, built, cone, sensor] = marks.gauge({
    deck  : deck,
    hook  : 'tm',
    post  : false,
    reach : width - sea.sensor,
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
        marks.depthWash(sea.mid, layout),
        svg.el('clipPath', { id: 'tr-sky' }, [svg.el('path', { class: strip.hook('sky'), d: first.sky })])
      ]),
      defs!,
      svg.el('path', { class: marked('depth', 'body'), d: first.body, fill: paint.filled('depth') }),
      beamOf(first),
      svg.el('path', { class: marked('trace', 'trace'), d: first.trace }),
      svg.el('g', { class: strip.hook('lit'), opacity: paint.opacityOf(first.shown, 1) }, [
        gathered(['pass'], first.lit.map(d => svg.el('path', { class: marked('edge', 'edge'), d })))
      ]),
      gathered(['place'], first.pins.flatMap((pin, index) => standing(pin, places[index]!, layout))),
      svg.el('g', { class: paint.of('lanterns') }, layout.lanterns.at.map((one, index) =>
        svg.el('g', { class: strip.hook('lantern'), transform: first.lanterns[index]! }, carved(one)))),
      svg.el('path', { class: paint.of('datum'), d: svg.level(zero, inset, width - inset) }),
      built!,
      gathered(['d'], [cone!]),
      gathered(['d', 'z'], [sensor!]),
      callout(first.chain, sea, layout)
    ],
    { spec }
  )
}
