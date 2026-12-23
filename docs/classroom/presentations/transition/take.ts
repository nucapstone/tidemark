/**
 * A transition's take: what it reads of both slides the first time it draws,
 * a drawing for every moment, the parts it draws in the veil in their place,
 * and the fade it falls back to where a slide has changed past reading.
 * A take draws clear of the speaker's corner unless it unclips it.
 */
import { cubicInOut, node } from '@tidemark/kit/drawing'

import * as schemas from '../stage/schemas.ts'
import { opacityOf, uid } from '../stage/svg.ts'
import type { Moment, Take } from './transition.ts'

/**
 * A take as a transition declares it: its name, its run, its voice, and what
 * it builds from both slides the first time it draws, which hands back the
 * drawing for each moment.
 */
interface Declared extends Omit<Take, 'draw'> {
  build: (reading: Reading) => Moment
}

/**
 * A mask in the veil a layer is seen through, its contents drawn in the
 * stage's units across the layer's box.
 */
export interface Mask {
  g: SVGGElement
  on: (layer: HTMLElement) => void
  whole: () => SVGRectElement
}

/**
 * What a take reads the first time it draws: the veil and its definitions,
 * the layer it draws in, which leaves the speaker's corner clear, both slides'
 * layers, and both slides' drawings.
 */
export interface Reading {
  defs: SVGDefsElement
  from: SVGSVGElement
  incoming: HTMLElement
  layer: SVGGElement
  outgoing: HTMLElement
  to: SVGSVGElement
  veil: SVGSVGElement
}

/**
 * What a moment clears on each layer before it draws, so a take that came
 * before leaves nothing behind.
 */
const SHOWN = [
  'clipPath',
  'maskImage',
  'transform',
  'transformOrigin',
  'opacity',
  'filter',
  'borderRadius',
  'overflow',
  'boxShadow'
] as const
/**
 * The parts of either slide a take has hidden or faded, shown again at the
 * start of every moment and once the take has run, each faded one with its
 * own opacity and the one the take wrote over it.
 */
const HIDDEN = new Map<HTMLElement | SVGElement, { own: string; written: string } | null>()

/**
 * What a take has laid beside either slide's layer, taken away once it has run.
 */
const LAID = new Set<Element>()

/**
 * Lays `pieces` after `layer`, outside the veil, where a take draws under or
 * over a slide's layer. They stay until the take has run.
 */
export function lay(layer: Element, ...pieces: Element[]): void {
  layer.after(...pieces)
  for (const piece of pieces) LAID.add(piece)
}

/**
 * What a take has written on a slide's own parts, put back once it has run.
 */
const UNDONE = new Set<() => void>()

/**
 * Runs `undo` once the take ends, since no moment is painted at its end.
 */
export function afterwards(undo: () => void): void {
  UNDONE.add(undo)
}

/**
 * Clears what every moment draws afresh on `layer`, its own look and every
 * part a take hid or faded. A part whose slide has written its opacity since
 * the take did keeps the slide's.
 */
function bare(layer: HTMLElement): void {
  for (const property of SHOWN) layer.style[property] = ''
  for (const [part, fade] of HIDDEN) {
    part.style.visibility = ''
    if (fade && part.style.opacity === fade.written) part.style.opacity = fade.own
    HIDDEN.set(part, null)
  }
}

/**
 * Hides `piece`, a part of either slide a take draws in the veil in its place,
 * while the take needs it hidden, or shows it only `part` of the way to its own
 * opacity. Every moment starts with each such part shown again.
 */
export function away(piece: Element | null | undefined, gone = true, part = 1): void {
  if (!(piece instanceof SVGElement || piece instanceof HTMLElement)) return
  let fade = HIDDEN.get(piece) ?? null
  piece.style.visibility = gone ? 'hidden' : ''
  if (!gone && part < 1) {
    const own = fade ? fade.own : piece.style.opacity
    piece.style.opacity = opacityOf(part * Number(own || 1))
    fade = { own, written: piece.style.opacity }
  }
  HIDDEN.set(piece, fade)
}

/**
 * A mask in the veil's definitions, where `whole` adds a rect over the whole
 * frame, clear until a take fades it in.
 */
export function maskOf(defs: SVGDefsElement): Mask {
  const id = uid('mask')
  const mask = node(
    'mask',
    {
      height: 1,
      id: id,
      maskContentUnits: 'objectBoundingBox',
      maskUnits: 'objectBoundingBox',
      width: 1,
      x: 0,
      y: 0
    },
    defs
  )
  const g = node('g', { transform: `scale(${1 / schemas.W} ${1 / schemas.H})` }, mask)
  const seen = `url(#${id})`
  return {
    g: g,
    on: layer => {
      layer.style.maskImage = seen
    },
    whole: () =>
      node(
        'rect',
        {
          fill: '#fff',
          height: schemas.H + 20,
          opacity: 0,
          width: schemas.W + 20,
          x: -10,
          y: -10
        },
        g
      )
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
    const defs = node('defs', {}, veil)
    const id = uid('corner')
    const { x, y } = schemas.SPOT.clear
    const clear = `M-80 -80H${schemas.W + 80}V${y - 15}H${x - 15}V${schemas.H + 80}H-80Z`
    node('path', { d: clear }, node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs))
    const layer = node('g', { 'clip-path': `url(#${id})` }, veil)
    let frame: Moment | null = null
    const fallBack = (): void => {
      layer.replaceChildren()
      frame = (t, incoming) => {
        incoming.style.opacity = opacityOf(cubicInOut(t))
      }
    }
    return (t, incoming, outgoing) => {
      bare(incoming)
      bare(outgoing)
      if (t >= 1) {
        layer.style.display = 'none'
        HIDDEN.clear()
        for (const piece of LAID) piece.remove()
        LAID.clear()
        for (const undo of UNDONE) undo()
        UNDONE.clear()
        return
      }
      try {
        frame ??= build({
          defs: defs,
          from: outgoing.querySelector('svg.tk-slide')!,
          incoming: incoming,
          layer: layer,
          outgoing: outgoing,
          to: incoming.querySelector('svg.tk-slide')!,
          veil: veil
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

/**
 * Clips `layer` round the speaker's portrait and stamp alone, in place of the
 * whole corner box, so a drawing runs whole up to both.
 */
export function unclipCorner(defs: SVGDefsElement, layer: SVGGElement, veil: SVGSVGElement): void {
  const corner = veil.parentElement!.querySelector('.tk-corner')
  if (!corner) return layer.removeAttribute('clip-path')
  const { H, SPOT, W } = schemas
  const id = uid('badge')
  const r = SPOT.r + 3.5
  let cut = `M${SPOT.cx - r} ${SPOT.cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
  const stamp = corner.querySelector<SVGRectElement>('.tk-label rect')
  if (stamp) {
    const { height, width, x, y } = stamp.getBBox()
    const k = Number(stamp.getAttribute('rx')) + 2.5
    cut +=
      `M${x - 2.5 + k} ${y - 2.5}h${width + 5 - 2 * k}a${k} ${k} 0 0 1 ${k} ${k}v${height + 5 - 2 * k}` +
      `a${k} ${k} 0 0 1 ${-k} ${k}h${2 * k - width - 5}a${k} ${k} 0 0 1 ${-k} ${-k}v${2 * k - height - 5}` +
      `a${k} ${k} 0 0 1 ${k} ${-k}Z`
  }
  const clip = node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs)
  node('path', { 'clip-rule': 'evenodd', d: `M-80 -80H${W + 80}V${H + 80}H-80Z${cut}` }, clip)
  layer.setAttribute('clip-path', `url(#${id})`)
}
