/**
 * Slide 1's still ground as pictures. The shallows, the land, and the graticule
 * keep their shape, yet WebKit strokes and masks them again on every frame a
 * mark moves over them, so each is painted once to a canvas for the stage's
 * size and scheme and shown as an image in place of its drawing.
 */
import type { Scene } from '../../beats/scene.ts'
import * as map from './opening-map.ts'

/**
 * Paths filled and stroked as `like` is styled, together at the opacity
 * `alpha`.
 */
export interface Coat {
  like: Element
  paths: readonly string[]
  alpha?: number
}

/**
 * The stage x between which the mask over the chart fades it in.
 */
export type Fade = readonly [from: number, to: number]

const TALL = map.AREA.foot - map.AREA.top
const WIDE = map.AREA.right - map.AREA.left
/**
 * The address of each picture painted, by what it was painted from.
 */
const made = new Map<string, string>()

/**
 * The address of the picture kept under `key`, painted by `paint` the first
 * time and decoded before it is handed on.
 */
async function addressed(key: string, paint: () => HTMLCanvasElement | undefined): Promise<string | undefined> {
  let address = made.get(key)
  if (!address) {
    const canvas = paint()
    const blob = canvas && (await new Promise<Blob | null>(done => canvas.toBlob(done)))
    if (!blob) return undefined
    address = URL.createObjectURL(blob)
    made.set(key, address)
  }
  await Object.assign(new Image(), { src: address }).decode()
  return address
}

/**
 * Draws `coat` on `pen`, and reports whether the canvas took its colors, which
 * an engine that cannot read one leaves as they stood.
 */
function laid(pen: CanvasRenderingContext2D, { like, paths }: Coat): boolean {
  const style = getComputedStyle(like)
  const took = (name: 'fillStyle' | 'strokeStyle', color: string): boolean => {
    pen[name] = '#010203'
    pen[name] = color
    return pen[name] !== '#010203'
  }
  const [filled, stroked] = [style.fill !== 'none', style.stroke !== 'none']
  if ((filled && !took('fillStyle', style.fill)) || (stroked && !took('strokeStyle', style.stroke))) return false
  pen.lineCap = style.strokeLinecap as CanvasLineCap
  pen.lineJoin = style.strokeLinejoin as CanvasLineJoin
  pen.lineWidth = Number.parseFloat(style.strokeWidth)
  for (const d of paths) {
    const path = new Path2D(d)
    if (filled) pen.fill(path, style.fillRule as CanvasFillRule)
    if (stroked) pen.stroke(path)
  }
  return true
}

/**
 * A pen on a canvas of `width` by `height` pixels that works in stage units, or
 * nothing where the canvas gives no context.
 */
function penned(width: number, height: number): CanvasRenderingContext2D | undefined {
  const pen = Object.assign(document.createElement('canvas'), { height, width }).getContext('2d')
  pen?.setTransform(width / WIDE, 0, 0, height / TALL, (-map.AREA.left * width) / WIDE, (-map.AREA.top * height) / TALL)
  return pen ?? undefined
}

/**
 * One canvas of `groups` laid over one another, each faded in along `fade` as
 * the mask fades it, or nothing where a canvas cannot draw them.
 */
function printed(
  groups: readonly (readonly Coat[])[],
  [from, to]: Fade,
  width: number,
  height: number
): HTMLCanvasElement | undefined {
  const [sheet, group, coat] = [penned(width, height), penned(width, height), penned(width, height)]
  if (!sheet || !group || !coat) return undefined
  const ramp = group.createLinearGradient(from, 0, to, 0)
  ramp.addColorStop(0, 'rgb(0 0 0 / 0)')
  ramp.addColorStop(1, 'rgb(0 0 0 / 1)')
  for (const coats of groups) {
    wipe(group)
    for (const each of coats) {
      wipe(coat)
      if (!laid(coat, each)) return undefined
      stamp(group, coat, each.alpha)
    }
    group.globalCompositeOperation = 'destination-in'
    group.fillStyle = ramp
    group.fillRect(map.AREA.left, map.AREA.top, WIDE, TALL)
    group.globalCompositeOperation = 'source-over'
    stamp(sheet, group)
  }
  return sheet.canvas
}

/**
 * Lays `from` over `onto`, pixel for pixel, at the opacity `alpha`.
 */
function stamp(onto: CanvasRenderingContext2D, from: CanvasRenderingContext2D, alpha = 1): void {
  onto.save()
  onto.setTransform(1, 0, 0, 1, 0, 0)
  onto.globalAlpha = alpha
  onto.drawImage(from.canvas, 0, 0)
  onto.restore()
}

/**
 * Empties the canvas of `pen`.
 */
function wipe(pen: CanvasRenderingContext2D): void {
  pen.clearRect(map.AREA.left - 1, map.AREA.top - 1, WIDE + 2, TALL + 2)
}

/**
 * Shows a picture of `groups`, named `name`, in place of what `holder` draws,
 * painting it again as the stage's size or the page's scheme changes. The
 * drawing stands until its picture has loaded.
 */
export function pictured(
  sc: Scene,
  holder: SVGGElement,
  name: string,
  groups: readonly (readonly Coat[])[],
  fade: Fade
): void {
  const drawn = [...holder.children] as SVGElement[]
  const box = { height: TALL, width: WIDE, x: map.AREA.left, y: map.AREA.top }
  const picture = sc.el('image', { ...box, preserveAspectRatio: 'none' }, holder)
  const show = (ready: boolean): void => {
    picture.style.display = ready ? '' : 'none'
    for (const part of drawn) part.style.display = ready ? 'none' : ''
  }
  show(false)
  if (typeof ResizeObserver === 'undefined') return

  let wanted = ''
  const draw = async (): Promise<void> => {
    const host = sc.svg.parentElement
    if (!host) return
    // The stage is 1600 by 900 units, fitted whole inside its host.
    const scale = Math.min(host.clientWidth / 1600, host.clientHeight / 900) * devicePixelRatio
    if (!(scale > 0)) return
    const [width, height] = [Math.round(WIDE * scale), Math.round(TALL * scale)]
    const inks = groups.flat().map(({ like }) => {
      const { fill, stroke } = getComputedStyle(like)
      return `${fill} ${stroke}`
    })
    const key = `${name} ${width} ${height} ${inks.join()}`
    if (key === wanted) return
    wanted = key
    show(false)
    const address = await addressed(key, () => printed(groups, fade, width, height))
    if (!address || key !== wanted) return
    if (picture.getAttribute('href') === address) return show(true)
    picture.addEventListener('load', () => key === wanted && show(true), { once: true })
    picture.setAttribute('href', address)
  }

  new ResizeObserver(() => void draw()).observe(sc.svg)
  const themed = new MutationObserver(() => {
    if (!sc.svg.isConnected) themed.disconnect()
    else void draw()
  })
  themed.observe(document.documentElement, { attributeFilter: ['class'] })
}
