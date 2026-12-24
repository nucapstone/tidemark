/**
 * Slide 1's still ground as pictures. The shallows, the land, and the graticule
 * keep their shape, yet WebKit strokes and masks them again on every frame a
 * mark moves over them, so each is painted once to a canvas for the stage's
 * size and scheme and shown as an image in place of its drawing.
 */
import type { Scene } from '../../beats/scene.ts'
import { pixels } from '../../stage/svg.ts'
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

/**
 * A picture's size in screen pixels, and the box it covers in stage units.
 */
interface Frame {
  height: number
  width: number
  wide: number
  tall: number
  x: number
  y: number
}

/**
 * The image that last showed each picture, by what the picture was painted
 * from.
 */
const loaded = new Map<string, SVGImageElement>()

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
    const blob = await new Promise<Blob | null>(done => {
      if (canvas) canvas.toBlob(done)
      else done(null)
    })
    if (!blob) return undefined
    address = URL.createObjectURL(blob)
    made.set(key, address)
  }
  await Object.assign(new Image(), { src: address }).decode()
  return address
}

/**
 * The frame covering the chart whose edges fall on the screen's pixels, so its
 * picture is shown without resampling, or nothing while `host` has no size.
 */
function framed(host: Element): Frame | undefined {
  const [across, down] = [host.clientWidth * devicePixelRatio, host.clientHeight * devicePixelRatio]
  // The stage is 1600 by 900 units, fitted whole inside its host and centered.
  const scale = Math.min(across / 1600, down / 900)
  if (!(scale > 0)) return undefined
  const [ox, oy] = [(across - 1600 * scale) / 2, (down - 900 * scale) / 2]
  const [left, top] = [Math.floor(ox + map.AREA.left * scale), Math.floor(oy + map.AREA.top * scale)]
  const width = Math.ceil(ox + map.AREA.right * scale) - left
  const height = Math.ceil(oy + map.AREA.foot * scale) - top
  return {
    height,
    tall: height / scale,
    wide: width / scale,
    width,
    x: (left - ox) / scale,
    y: (top - oy) / scale
  }
}

/**
 * The colors `coats` are filled and stroked in on the page.
 */
function inked(coats: readonly Coat[]): string {
  return coats
    .map(({ like }) => {
      const { fill, stroke } = getComputedStyle(like)
      return `${fill} ${stroke}`
    })
    .join()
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
  pen.lineWidth = pixels(style.strokeWidth)
  for (const shape of paths.map(d => new Path2D(d))) {
    if (filled) pen.fill(shape, style.fillRule as CanvasFillRule)
    if (stroked) pen.stroke(shape)
  }
  return true
}

/**
 * A pen on a canvas of `frame`'s size that works in stage units, or nothing
 * where the canvas gives no context.
 */
function penned({ height, wide, width, x, y }: Frame): CanvasRenderingContext2D | undefined {
  const pen = Object.assign(document.createElement('canvas'), { height, width }).getContext('2d')
  const scale = width / wide
  pen?.setTransform(scale, 0, 0, scale, -x * scale, -y * scale)
  return pen ?? undefined
}

/**
 * One canvas of `groups` laid over one another inside the chart, each faded in
 * along `fade` as the mask fades it, or nothing where a canvas cannot draw
 * them.
 */
function printed(groups: readonly (readonly Coat[])[], [from, to]: Fade, frame: Frame): HTMLCanvasElement | undefined {
  const [sheet, group, coat] = [penned(frame), penned(frame), penned(frame)]
  if (!sheet || !group || !coat) return undefined
  const { AREA } = map
  sheet.beginPath()
  sheet.rect(AREA.left, AREA.top, AREA.right - AREA.left, AREA.foot - AREA.top)
  sheet.clip()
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
    group.fillRect(frame.x, frame.y, frame.wide, frame.tall)
    group.globalCompositeOperation = 'source-over'
    stamp(sheet, group)
  }
  return sheet.canvas
}

/**
 * The image that has the picture kept under `key` loaded, where no slide on the
 * page shows it.
 */
function spared(key: string): SVGImageElement | undefined {
  const image = loaded.get(key)
  return image && !image.isConnected && image.getAttribute('href') === made.get(key) ? image : undefined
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
  pen.save()
  pen.setTransform(1, 0, 0, 1, 0, 0)
  pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height)
  pen.restore()
}

/**
 * Shows a picture of `groups`, named `name`, in place of what `holder` draws,
 * painting it again as the stage's size or the page's scheme changes. The
 * drawing stands until its picture has loaded, and a slide built again takes
 * the loaded picture of the one before it, so its first frame draws no mask.
 */
export function pictured(
  sc: Scene,
  holder: SVGGElement,
  name: string,
  groups: readonly (readonly Coat[])[],
  fade: Fade
): void {
  const drawn = [...holder.children] as SVGElement[]
  let picture = sc.el('image', { preserveAspectRatio: 'none' }, holder)
  const show = (ready: boolean): void => {
    picture.style.display = ready ? '' : 'none'
    for (const part of drawn) part.style.display = ready ? 'none' : ''
  }
  show(false)
  if (typeof ResizeObserver === 'undefined') return

  let wanted = ''
  const draw = async (): Promise<void> => {
    const frame = sc.svg.parentElement && framed(sc.svg.parentElement)
    if (!frame) return
    const key = `${name} ${Object.values(frame).join()} ${inked(groups.flat())}`
    if (key === wanted) return
    wanted = key
    const spare = spared(key)
    if (spare) {
      picture.replaceWith(spare)
      picture = spare
      return show(true)
    }
    show(false)
    const address = await addressed(key, () => printed(groups, fade, frame))
    if (!address || key !== wanted) return
    seat(picture, frame)
    const ready = (): void => {
      if (key !== wanted) return
      loaded.set(key, picture)
      show(true)
    }
    if (picture.getAttribute('href') === address) return ready()
    picture.addEventListener('load', ready, { once: true })
    picture.setAttribute('href', address)
  }

  // Taken off a slide that has left, the picture no longer keeps the slide's drawing in memory.
  const leave = (): void => {
    if (picture.parentNode === holder) picture.remove()
  }
  watched(sc.svg, () => void draw(), leave)
}

/**
 * Sets `picture` over the box `frame` covers.
 */
function seat(picture: SVGImageElement, { tall, wide, x, y }: Frame): void {
  for (const [side, value] of Object.entries({ height: tall, width: wide, x, y })) {
    picture.setAttribute(side, String(value))
  }
}

/**
 * Runs `draw` as `part` changes size or the page its scheme, then runs `leave`
 * at the first change after the part has left the page. Leaving is itself a
 * change of size for a part that had one.
 */
function watched(part: Element, draw: () => void, leave: () => void): void {
  const changed = (): void => {
    if (part.isConnected) return draw()
    sized.disconnect()
    themed.disconnect()
    leave()
  }
  const themed = new MutationObserver(changed)
  const sized = new ResizeObserver(changed)
  sized.observe(part)
  themed.observe(document.documentElement, { attributeFilter: ['class'] })
}
