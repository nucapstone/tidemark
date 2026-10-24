/**
 * The water the closing cue draws on the glass in front of the last slide, in
 * a veil over the whole frame: its body and its rim, its sheen, the foam where
 * it breaks, the bubbles rising in it, and the beads and rivulets it leaves as
 * it drains. Every frame moves what it draws in place.
 */
import { lerp, node }         from '../../../../.vitepress/lib/shared/svg.ts'
import { H, W }               from '../../stage/schemas.ts'
import { opacityOf, uid }     from '../../stage/svg.ts'
import { veilIn }             from '../../transition/transition.ts'
import { frothing, glossing } from './filters.ts'

/**
 * A bead of water on the glass: its mark and that mark's place, where it
 * stands and where it started, its size, and the trail it leaves sliding.
 */
export interface Bead {
  place : SVGTransform
  r     : number
  shown : boolean
  trail : SVGLineElement | null
  use   : SVGUseElement
  x     : number
  y     : number
  y0    : number
}

/**
 * One stop of a gradient: its offset, the class its color takes from the
 * sheet, and its opacity.
 */
type Stop = readonly [offset: number, cls: string, alpha: number]

/**
 * The stops each of the water's gradients runs through: a bead's from its
 * clear heart out to its dark rim, the break's foam fading below the top of
 * the water, and the water's color down from its edge, pale at the edge and
 * deepening below it.
 */
const STOPS = {
  ride : [[0, 'tk-stop-light', 1], [0.35, 'tk-stop-light', 0.6], [1, 'tk-stop-light', 0]],

  bead: [
    [0, 'tk-stop-light', 0.03], [0.55, 'tk-stop-light', 0.07], [0.8, 'tk-stop-light', 0.42],
    [0.91, 'tk-stop-light', 0.14], [1, 'tk-stop-shade', 0.5]
  ],

  tint: [
    [0, 'tk-stop-edge', 0.26], [0.03, 'tk-stop-pale', 0.14], [0.3, 'tk-stop-deep', 0.18],
    [1, 'tk-stop-night', 0.3]
  ]
} as const satisfies Record<string, readonly Stop[]>

/**
 * A gradient down the frame from its top over `length` units through each of
 * `list`, named for `name`, which a frame moves with the surface it follows.
 */
function downward(
  defs   : SVGDefsElement,
  name   : string,
  length : number,
  list   : readonly Stop[]
): SVGLinearGradientElement {
  const gradient = node('linearGradient', {
    gradientUnits : 'userSpaceOnUse',
    id            : uid(name),
    x1            : 0,
    x2            : 0,
    y1            : 0,
    y2            : length
  }, defs)
  return stops(gradient, list)
}

/**
 * A bead of water on glass, drawn once in `defs`: clear at its heart, bright
 * where light gathers along its foot, dark at its rim, and a glint near its
 * top.
 */
function drop(defs: SVGDefsElement): string {
  const glass = node('radialGradient', { cx: 0.5, cy: 0.5, fx: 0.5, fy: 0.74, id: uid('bead'), r: 0.5 }, defs)
  const bead  = stops(glass, STOPS.bead)
  const drawn = node('g', { id: uid('drop') }, defs)
  node('circle', { fill: `url(#${bead.id})`, r: 1 }, drawn)
  node('circle', {
    'class'        : 'tk-water-light',
    'cx'           : -0.34,
    'cy'           : -0.38,
    'fill-opacity' : 0.85,
    'r'            : 0.16
  }, drawn)
  return `#${drawn.id}`
}

/**
 * The water's rim on `body` as uses of `rim`: its shadow a little below it,
 * and its bright line.
 */
function rimmed(body: SVGGElement, rim: SVGPolylineElement): void {
  node('use', {
    'href'           : `#${rim.id}`,
    'class'          : 'tk-water-shade',
    'stroke-opacity' : 0.3,
    'stroke-width'   : 5,
    'transform'      : 'translate(0 6)'
  }, body)
  node('use', {
    'href'            : `#${rim.id}`,
    'class'           : 'tk-water-line',
    'stroke-linejoin' : 'round',
    'stroke-opacity'  : 0.62,
    'stroke-width'    : 2.2
  }, body)
}

/**
 * Sets each of `list` on `gradient` as a stop, handing the gradient back.
 */
function stops<Gradient extends SVGGradientElement>(gradient: Gradient, list: readonly Stop[]): Gradient {
  for (const [offset, cls, alpha] of list) {
    node('stop', { 'class': cls, 'offset': offset, 'stop-opacity': alpha }, gradient)
  }
  return gradient
}

/**
 * The water on the glass: its outline and its rim drawn once in the veil's
 * definitions, the water's body, its clip, its rim, and the rim's shadow each
 * using one of them, so a frame moves each line's points once.
 */
export class Water {
  /**
   * The group the beads are drawn in.
   */
  readonly beads   : SVGGElement
  readonly defs    : SVGDefsElement
  /**
   * The white over the whole frame as the water breaks over the top.
   */
  readonly flash   : SVGRectElement
  /**
   * The water's body and everything drawn in it.
   */
  readonly body    : SVGGElement
  readonly outline : SVGPolygonElement
  readonly rim     : SVGPolylineElement
  /**
   * The gradient the water's color runs down from its edge.
   */
  readonly tint    : SVGLinearGradientElement
  readonly trails  : SVGGElement
  /**
   * The group inside the water, where the bubbles rise.
   */
  readonly under   : SVGGElement

  readonly #cut    : SVGNumber
  readonly #drop   : string
  readonly #foamy  : SVGGElement
  readonly #ride   : SVGLinearGradientElement
  readonly #sheen  : SVGFEOffsetElement
  readonly #veil   : SVGSVGElement

  constructor(frame: Element, seed: number) {
    this.#veil   = veilIn(frame)
    this.defs    = node('defs', {}, this.#veil)
    this.#drop   = drop(this.defs)
    const foam   = frothing(this.defs, seed)
    const gloss  = glossing(this.defs, seed)
    this.#cut    = foam.cut
    this.#sheen  = gloss.sheen
    this.tint    = downward(this.defs, 'tint', 300, STOPS.tint)
    this.#ride   = downward(this.defs, 'ride', 1, STOPS.ride)
    this.outline = node('polygon', { id: uid('outline') }, this.defs)
    this.rim     = node('polyline', {
      'fill'          : 'none',
      'id'            : uid('rim'),
      'vector-effect' : 'non-scaling-stroke'
    }, this.defs)
    const clip  = node('clipPath', { id: uid('shape') }, this.defs)
    const shape = `url(#${clip.id})`
    node('use', { href: `#${this.outline.id}` }, clip)
    this.body = node('g', { opacity: 0 }, this.#veil)
    node('use', { fill: `url(#${this.tint.id})`, href: `#${this.outline.id}` }, this.body)
    node('rect', {
      'class'     : 'tk-water-light',
      'clip-path' : shape,
      'filter'    : `url(#${gloss.filter.id})`,
      'height'    : H + 320,
      'opacity'   : 0.2,
      'width'     : W,
      'y'         : -320
    }, this.body)
    this.under  = node('g', { 'clip-path': shape }, this.body)
    this.#foamy = node('g', { 'clip-path': shape, 'opacity': 0 }, this.body)
    node('rect', {
      fill   : `url(#${this.#ride.id})`,
      filter : `url(#${foam.filter.id})`,
      height : H,
      width  : W
    }, this.#foamy)
    rimmed(this.body, this.rim)
    this.trails = node('g', { 'class': 'tk-water-line', 'fill': 'none', 'stroke-linecap': 'round' })
    this.#veil.append(this.trails)
    this.beads = node('g', {}, this.#veil)
    this.flash = node('rect', { class: 'tk-water-light', height: H, opacity: 0, width: W }, this.#veil)
  }

  /**
   * A bead of water on the glass `r` across at (`x`, `y`), hidden until shown.
   */
  bead(x: number, y: number, r: number): Bead {
    const use   = node('use', { href: this.#drop, opacity: 0 }, this.beads)
    const place = use.transform.baseVal.appendItem(this.#veil.createSVGTransform())
    use.transform.baseVal.appendItem(this.#veil.createSVGTransform()).setScale(r, r)
    place.setTranslate(x, y)
    return { place, r, shown: false, trail: null, use, x, y, y0: y }
  }

  /**
   * Takes the veil down.
   */
  dispose(): void {
    this.#veil.remove()
  }

  /**
   * Foam at `level`, all white at 1 and gone at 0, on the surface at
   * `surface`.
   */
  foamAt(level: number, surface: number): void {
    this.#foamy.style.opacity = opacityOf(0.8 * level)
    if (level <= 0) return
    this.#cut.value             = -lerp(2.3, 0.7, level)
    this.#ride.y1.baseVal.value = surface - 20
    this.#ride.y2.baseVal.value = surface + 300
  }

  /**
   * The sheen's noise drifted `dy` units down, as the warp's drifts.
   */
  sheenAt(dy: number): void {
    this.#sheen.dy.baseVal = dy
  }

  /**
   * Slides `bead` on down the glass, `dt` seconds on at a pace that swells and
   * eases with `phase`, leaving a faint trail where it has been.
   */
  slip(bead: Bead, t: number, dt: number, phase: number): void {
    bead.y += dt * 44 * (1 + 0.4 * Math.sin(phase + t * 2.2))
    bead.place.setTranslate(bead.x, bead.y)
    bead.trail ??= node('line', {
      'stroke-opacity' : 0.12,
      'stroke-width'   : +(bead.r * 0.7).toFixed(1),
      'x1'             : bead.x,
      'x2'             : bead.x,
      'y1'             : bead.y0
    }, this.trails)
    bead.trail.y2.baseVal.value = bead.y
  }
}
