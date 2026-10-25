/**
 * A transition's take: what it reads of both slides the first time it draws,
 * a drawing for every moment, the parts it draws in the veil in their place,
 * and the fade it falls back to where a slide has changed past reading.
 * Nothing it draws moves through the speaker's corner.
 */
import { node }              from '../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicInOut }        from '../../../.vitepress/lib/shared/drawing/timing.ts'
import * as schemas          from '../stage/schemas.ts'
import { opacityOf, uid }    from '../stage/svg.ts'
import type { Moment, Take } from './transition.ts'

/**
 * A take as a transition declares it: its name, its run, its voice, and what
 * it builds from both slides the first time it draws, which hands back the
 * drawing for each moment.
 */
interface Declared extends Omit<Take, 'draw'> {
  build : (reading: Reading) => Moment
}

/**
 * A mask in the veil a layer is seen through, its contents drawn in the
 * stage's units across the layer's box.
 */
export interface Mask {
  g     : SVGGElement
  on    : (layer: HTMLElement) => void
  whole : () => SVGRectElement
}

/**
 * What a take reads the first time it draws: the veil and its definitions,
 * the layer it draws in, which leaves the speaker's corner clear, both slides'
 * layers, and both slides' drawings.
 */
export interface Reading {
  defs     : SVGDefsElement
  from     : SVGSVGElement
  incoming : HTMLElement
  layer    : SVGGElement
  outgoing : HTMLElement
  to       : SVGSVGElement
  veil     : SVGSVGElement
}

/**
 * What a moment clears on each layer before it draws, so a take that came
 * before leaves nothing behind.
 */
const SHOWN = [
  'clipPath', 'maskImage', 'transform', 'transformOrigin', 'opacity', 'filter', 'borderRadius', 'overflow',
  'boxShadow'
] as const
/**
 * The parts of either slide a take has hidden or faded, shown again at the
 * start of every moment and once the take has run.
 */
const HIDDEN = new Set<HTMLElement | SVGElement>()

/**
 * Clears what every moment draws afresh on `layer`, its own look and every
 * part a take hid.
 */
function bare(layer: HTMLElement): void {
  for (const property of SHOWN) layer.style[property] = ''
  for (const part of HIDDEN) {
    part.style.visibility = ''
    part.style.opacity    = ''
  }
}

/**
 * Hides `piece`, a part of either slide a take draws in the veil in its place,
 * while the take needs it hidden, or shows it only `part` of the way for a
 * part the slide never fades itself. Every moment starts with each such part
 * shown again, and hiding by visibility leaves a slide's own fades on opacity
 * untouched.
 */
export function away(piece: Element | null | undefined, gone = true, part = 1): void {
  if (!(piece instanceof SVGElement || piece instanceof HTMLElement)) return
  HIDDEN.add(piece)
  piece.style.visibility = gone ? 'hidden' : ''
  piece.style.opacity    = gone || part >= 1 ? '' : opacityOf(part)
}

/**
 * A mask in the veil's definitions, where `whole` adds a rect over the whole
 * frame, clear until a take fades it in.
 */
export function maskOf(defs: SVGDefsElement): Mask {
  const id   = uid('mask')
  const mask = node('mask', {
    height           : 1,
    id               : id,
    maskContentUnits : 'objectBoundingBox',
    maskUnits        : 'objectBoundingBox',
    width            : 1,
    x                : 0,
    y                : 0
  }, defs)
  const g    = node('g', { transform: `scale(${1 / schemas.W} ${1 / schemas.H})` }, mask)
  const seen = `url(#${id})`
  return {
    g     : g,
    on    : layer => { layer.style.maskImage = seen },
    whole : () => node('rect', {
      fill    : '#fff',
      height  : schemas.H + 20,
      opacity : 0,
      width   : schemas.W + 20,
      x       : -10,
      y       : -10
    }, g)
  }
}

/**
 * A take: `build` reads both slides the first time the take draws and hands
 * back its drawing for each moment `t`. A take whose slide has changed past
 * reading falls back to the next slide fading in.
 */
export const take = ({ build, ...declared }: Declared): Take => ({
  ...declared,

  draw(veil) {
    const defs     = node('defs', {}, veil)
    const id       = uid('corner')
    const { x, y } = schemas.SPOT.clear
    const clear    = `M-80 -80H${schemas.W + 80}V${y - 15}H${x - 15}V${schemas.H + 80}H-80Z`
    node('path', { d: clear }, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs))
    const layer              = node('g', { 'clip-path': `url(#${id})` }, veil)
    let frame: Moment | null = null
    const fallBack           = (): void => {
      layer.replaceChildren()
      frame = (t, incoming) => { incoming.style.opacity = opacityOf(cubicInOut(t)) }
    }
    return (t, incoming, outgoing) => {
      bare(incoming)
      bare(outgoing)
      if (t >= 1) {
        layer.style.display = 'none'
        HIDDEN.clear()
        return
      }
      try {
        frame ??= build({
          defs     : defs,
          from     : outgoing.querySelector('svg.tk-slide')!,
          incoming : incoming,
          layer    : layer,
          outgoing : outgoing,
          to       : incoming.querySelector('svg.tk-slide')!,
          veil     : veil
        })
        frame(t, incoming, outgoing)
      } catch {
        fallBack()
        bare(incoming)
        frame!(t, incoming, outgoing)
      }
    }
  }
})
