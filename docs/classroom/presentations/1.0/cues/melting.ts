/**
 * The last slide under the closing cue's water: the slide's own parts gathered
 * into one group a filter warps wherever the glass is wet, and every word and
 * mark on it split into pieces that sag and drip away on their own, the
 * speaker's corner among them. Every frame moves what it draws in place.
 */
import { type Point, clamp, node } from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import type { Corner }             from '../../corner/corner.ts'
import { seeded }                  from '../../stage/random.ts'
import * as schemas                from '../../stage/schemas.ts'
import { opacityOf }               from '../../stage/svg.ts'
import { dripping, warping }       from './filters.ts'
import * as pieces                 from './pieces.ts'

/**
 * Takes the slide's own animations off before its parts move under one
 * group, which would restart each with a jump, handing back each that carries
 * on from where it stands as an animation of its own. A slow drift that moves
 * a part holds still instead, written into its style, so it leaves no layer of
 * its own that every falling letter must clear.
 */
function carried(svg: SVGSVGElement): [Element, Keyframe[], EffectTiming][] {
  const kept: [Element, Keyframe[], EffectTiming][] = []
  for (const animation of svg.getAnimations({ subtree: true })) {
    const effect = animation.effect as KeyframeEffect
    const frames = effect.getKeyframes()
      .map(frame => Object.fromEntries(Object.entries(frame).filter(([key]) => key !== 'computedOffset')))
    const timing = effect.getTiming()
    const css    = animation instanceof CSSAnimation
    const delay  = Number(timing.delay) - Number(animation.currentTime)
    if (css && frames.some(frame => 'transform' in frame)) animation.commitStyles()
    else kept.push([effect.target!, frames, { ...timing, delay }])
    if (css) (effect.target as SVGElement).style.animation = 'none'
    animation.cancel()
  }
  return kept
}

/**
 * An image of where the glass is wet, white under the line through `edge`
 * down to the foot of a box `width` by `height`, clear above it, its edge
 * softened `soft`. It is drawn once as a bitmap at half size, since the warp
 * reads it again on every frame.
 */
function wetImage(edge: readonly Point[], width: number, height: number, soft: number): string {
  const canvas = Object.assign(document.createElement('canvas'), {
    height : Math.ceil(height / 2),
    width  : Math.ceil(width / 2)
  })
  const ctx  = canvas.getContext('2d')!
  ctx.filter = `blur(${soft / 2}px)`
  ctx.scale(0.5, 0.5)
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  for (const [x, y] of [...edge, [width, height], [0, height]] as const) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fill()
  return canvas.toDataURL()
}

/**
 * The slide under the water, its parts gathered and split, the warp and the
 * drip on them, and the speaker's corner gone under with it.
 */
export class Melting {
  /**
   * The slide's own parts but the pieces split from them.
   */
  readonly rest: SVGGElement

  readonly #back    : () => void
  readonly #carried : Animation[]
  readonly #flow    : SVGFEOffsetElement
  readonly #jolt    : SVGTransform
  #jolted           = false
  readonly #moved   : DOMMatrix
  readonly #pieces  : pieces.Piece[]
  readonly #sag     : SVGFEDisplacementMapElement
  readonly #slide   : SVGGElement
  readonly #warp    : SVGFEDisplacementMapElement
  readonly #wet     : SVGFEImageElement

  /**
   * Gathers the slide drawn in `svg` under the water, `corner` going under with
   * it, each filter's noise seeded from `seed`, and each piece's rate and lag
   * drawn from `random`.
   */
  constructor(svg: SVGSVGElement, corner: Corner, seed: number, random: () => number) {
    this.#moved = svg.createSVGMatrix()
    const kept  = carried(svg)
    this.#slide = node('g')
    this.rest   = node('g')
    this.rest.append(...svg.childNodes)
    node('rect', { class: 'tk-glass-ground', height: schemas.H, width: schemas.W }, this.#slide)
    this.#slide.append(this.rest)
    svg.append(this.#slide)
    this.#carried = kept.map(([target, frames, timing]) => target.animate(frames, timing))
    this.#jolt    = this.#slide.transform.baseVal.appendItem(svg.createSVGTransform())
    const melt    = node('g', {}, this.#slide)
    this.#pieces  = pieces.split(svg, this.#slide, melt, random)
    // The corner goes under as one more piece, its rate and lag drawn from a seed apart so the cue's own stay
    // as they were.
    const home = node('g', {}, melt)
    this.#back = corner.sink(home)
    this.#pieces.push(pieces.pieceOf(home, {
      alpha : 1,
      ink   : null,
      top   : schemas.SPOT.cy - schemas.SPOT.r,
      unit  : 1,
      x     : schemas.SPOT.cx,
      y     : schemas.SPOT.cy
    }, seeded(seed + 7)))
    const defs   = node('defs', {}, svg)
    const warped = warping(defs, seed)
    const drip   = dripping(defs, seed)
    ;[this.#flow, this.#warp, this.#wet, this.#sag] = [warped.flow, warped.warp, warped.wet, drip.sag]
    this.#slide.setAttribute('filter', `url(#${warped.filter.id})`)
    melt.setAttribute('filter', `url(#${drip.filter.id})`)
  }

  /**
   * Puts the corner back in its place and ends the animations carried over,
   * which the page's timeline would otherwise keep running on the slide once
   * it is taken down.
   */
  dispose(): void {
    this.#back()
    for (const animation of this.#carried) animation.cancel()
  }

  /**
   * The warp's noise drifted `dy` units down.
   */
  flowAt(dy: number): void {
    this.#flow.dy.baseVal = dy
  }

  /**
   * The slide knocked by the water, `amp` units at most and dying away, held a
   * little large so no edge shows, at `rate` of the knock's own pace.
   */
  jolt(amp: number, since: number, rate: number): void {
    if (amp < 0.05) {
      if (this.#jolted) this.#jolt.setTranslate(0, 0)
      this.#jolted = false
      return
    }
    this.#jolted  = true
    const k       = 1 + 2 * amp / schemas.H
    this.#moved.a = this.#moved.d = k
    this.#moved.e = schemas.W / 2 + amp * Math.sin(since * 74 * rate) - k * schemas.W / 2
    this.#moved.f = schemas.H / 2 + amp * 0.7 * Math.cos(since * 61 * rate) - k * schemas.H / 2
    this.#jolt.setMatrix(this.#moved)
  }

  /**
   * Each piece melting from its own start at its own rate: stretching down
   * from its top as it sags, up to `stretch` times its height more, then
   * dripping away, `drop` units down by the end. A letter fades through its
   * ink rather than as a group, so the page draws no layer apart for each.
   */
  meltAt(t: number, stretch: number, drop: number): void {
    for (const piece of this.#pieces) {
      const p = clamp((t - piece.start) * piece.rate / 1.6)
      if (p === piece.p) continue
      piece.p       = p
      const s       = 1 + stretch * p * p
      this.#moved.a = 1
      this.#moved.d = s
      this.#moved.e = 0
      this.#moved.f = piece.top * (1 - s) + drop * p ** 2.4 * piece.unit
      piece.pose.setMatrix(this.#moved)
      const fade = piece.alpha * (1 - clamp((p - 0.4) / 0.6))
      if (piece.ink) {
        piece.ink.letter.style.fillOpacity   = opacityOf(piece.ink.fill * fade)
        piece.ink.letter.style.strokeOpacity = opacityOf(piece.ink.stroke * fade)
      } else {
        piece.wrap.style.opacity = opacityOf(fade)
      }
    }
  }

  /**
   * Sets each piece's start from where it stands by `starts`, the moment the
   * water first passes it, a little after it, and later by its lag.
   */
  melting(starts: (x: number, y: number) => number): void {
    for (const piece of this.#pieces) piece.start = starts(piece.x, piece.y) + 0.03 + piece.lag * 0.45
  }

  /**
   * How far the warp behind wet glass and the letters' drip pull.
   */
  warpAt(warp: number, sag: number): void {
    this.#warp.scale.baseVal = warp
    this.#sag.scale.baseVal  = sag
  }

  /**
   * The wet image's box on the stage, from `y` down `height`.
   */
  wetAt(y: number, height: number): void {
    this.#wet.y.baseVal.value      = y
    this.#wet.height.baseVal.value = Math.max(height, 1)
  }

  /**
   * Draws the image of where the glass is wet once, the glass wet under the
   * line through `edge`, `height` tall, its edge softened.
   */
  wetUnder(edge: readonly Point[], height: number): void {
    this.#wet.setAttribute('href', wetImage(edge, schemas.W, height, 12))
  }
}
