import { onTestFinished, vi } from 'vitest'
import { setupVitestCanvasMock } from 'vitest-canvas-mock'

import { drawings } from '../../../../docs/.vitepress/theme/components/talk/drawings.ts'
import { OUTLINE } from '../../../../docs/classroom/presentations/2.0/talk/outline.ts'
import * as loop from '../../../../docs/classroom/presentations/beats/loop.ts'
import { Scene, type Slide } from '../../../../docs/classroom/presentations/beats/scene.ts'
import { define } from '../../../../docs/classroom/presentations/stage/defs.ts'
import { H, W } from '../../../../docs/classroom/presentations/stage/schemas.ts'
import { cornersIn, numbers } from '../../../../docs/classroom/presentations/transition/geometry.ts'
import { measuring, test as page } from '../harness/mounting.ts'

/**
 * Loads every slide's drawing, for a test placing the stage on any of them.
 */
export const everyDrawing = () => Promise.all(OUTLINE.map((_, index) => drawings.near(index)))
/**
 * A slide of one beat drawing nothing of its own, for a test to draw on.
 */
export const BLANK: Slide = { beats: ['one'], cls: 'tk-blank', draw: () => {}, name: 'Blank' }
/**
 * The stage's water blue, as the dark stage computes the rim's stroke.
 */
export const BLUE = '#7c91c4'
/**
 * The attributes a shape's own box is read from, by its tag: a circle's
 * middle and radius, a box's corner and size, a line's two ends, and the
 * points a polyline, a polygon, or a path runs through.
 */
const BOXES: Readonly<Record<string, (part: Element) => readonly number[]>> = {
  circle: part => {
    const [cx, cy, r] = ['cx', 'cy', 'r'].map(name => Number(part.getAttribute(name) ?? 0))
    return [cx! - r!, cy! - r!, cx! + r!, cy! + r!]
  },
  line: part => ['x1', 'y1', 'x2', 'y2'].map(name => Number(part.getAttribute(name) ?? 0)),
  path: part => cornersIn(part.getAttribute('d') ?? '').flat(),
  polygon: part => numbers(part.getAttribute('points') ?? ''),
  polyline: part => numbers(part.getAttribute('points') ?? ''),
  rect: part => {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(name => Number(part.getAttribute(name) ?? 0))
    return [x!, y!, x! + w!, y! + h!]
  },
  text: part => {
    const [x, y] = ['x', 'y'].map(name => Number(part.getAttribute(name) ?? 0))
    return [x!, y! - 16, x! + 10 * (part.textContent?.length ?? 0), y! + 4]
  },
  tspan: part => [...BOXES['text']!(part.parentElement!)]
}
/**
 * The values a browser computes for an opacity, a stroke width, and a
 * visibility no sheet sets.
 */
const INITIAL = { opacity: '1', strokeWidth: '1px', visibility: 'visible' } as const
/**
 * Spies on the canvas methods `vitest-canvas-mock` replaces, so `restoreMocks`
 * puts the originals back over its stand-ins along with every other spy.
 */
const spying = vi.hoisted(() => (): void => {
  for (const method of ['getContext', 'toBlob', 'toDataURL'] as const) {
    vi.spyOn(HTMLCanvasElement.prototype, method)
  }
})

// `vitest-canvas-mock` replaces the methods as it loads too, so the first spies go on ahead of its import.
vi.hoisted(spying)

/**
 * A page like every component test's whose frames fire on its stopped clock,
 * one every `FRAME` milliseconds as `after` moves it on, which a test of a talk's drawing on
 * animation frames runs on.
 */
export const test = page.extend({ frame: 'clocked' })

/**
 * The box `part` stands in, read from its own attributes where its shape
 * names them and joined from its children's otherwise, or none where neither
 * holds one.
 */
function boxOf(part: Element): DOMRect {
  const read = BOXES[part.tagName.toLowerCase()]
  const flat = read ? read(part) : []
  const xs = flat.filter((_, k) => k % 2 === 0)
  const ys = flat.filter((_, k) => k % 2 === 1)
  if (xs.length > 0) {
    return new DOMRect(
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys)
    )
  }
  const boxes = [...part.children].map(boxOf).filter(box => box.width || box.height)
  if (boxes.length === 0) return new DOMRect()
  const [x0, y0] = [Math.min(...boxes.map(box => box.x)), Math.min(...boxes.map(box => box.y))]
  return new DOMRect(
    x0,
    y0,
    Math.max(...boxes.map(box => box.right)) - x0,
    Math.max(...boxes.map(box => box.bottom)) - y0
  )
}

/**
 * The faces a page has loaded, which a plate fitted to its words waits on,
 * standing in for the `FontFaceSet` happy-dom leaves out until the test ends.
 */
function fontsLoaded(): void {
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } })
  onTestFinished(() => {
    Reflect.deleteProperty(document, 'fonts')
  })
}

/**
 * Every attribute and inline style a drawing writes that holds a number gone
 * wrong: not a number, an infinity, or undefined.
 */
export const broken = (svg: SVGSVGElement): string[] =>
  [svg, ...svg.querySelectorAll('*')]
    .flatMap(part => [...part.attributes].map(({ value }) => value))
    .filter(value => /NaN|Infinity|undefined/u.test(value))

/**
 * Draws every canvas on the page through the 2D context `vitest-canvas-mock`
 * stands in with, which keeps every call drawn on it, since happy-dom draws
 * on none, until the test ends.
 */
export const canvases = (): void => {
  spying()
  setupVitestCanvasMock(window)
}

/**
 * A frame on the page as the step-through stands one, which its layers and
 * the speaker's corner go in.
 */
export function framed(): HTMLElement {
  const frame = Object.assign(document.createElement('div'), { className: 'tk-frame' })
  document.body.append(frame)
  return frame
}

/**
 * Lays the stage out and styles it as a browser would at its own size, since
 * happy-dom lays out nothing and leaves every computed value but a sheet's
 * empty: each part of a drawing in the box its own attributes give it, each
 * letter of a line of words 10 units after the one before, each element of
 * the page across the whole stage, and every part whole and visible unless
 * its own style sets otherwise.
 */
export function laying(): void {
  const computing = window.getComputedStyle.bind(window)
  vi.spyOn(SVGGraphicsElement.prototype, 'getBBox').mockImplementation(function laid(this: Element) {
    return boxOf(this)
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function placed(this: Element) {
    return this instanceof SVGElement ? boxOf(this) : new DOMRect(0, 0, W, H)
  })
  vi.spyOn(SVGTextElement.prototype, 'getNumberOfChars').mockImplementation(function counted(this: Node) {
    return this.textContent?.length ?? 0
  })
  vi.spyOn(SVGTextElement.prototype, 'getStartPositionOfChar').mockImplementation(function set(
    this: Element,
    index: number
  ) {
    return new DOMPoint(Number(this.getAttribute('x') ?? 0) + 10 * index, Number(this.getAttribute('y') ?? 0))
  })
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (part, pseudo) =>
      new Proxy(computing(part, pseudo), {
        get: (style, key) =>
          key === 'opacity' || key === 'strokeWidth' || key === 'visibility'
            ? style[key] || INITIAL[key]
            : Reflect.get(style, key, style)
      })
  )
}

/**
 * `slide` drawn on a scene in a layer of its own on `parent`, numbered with
 * the `printed` folio where one is given, as the step-through stands each
 * slide, taken down once the test ends.
 */
export function staged(slide: Slide, parent: Element = document.body, printed?: number): Scene {
  const host = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  parent.append(host)
  const scene = new Scene(host, slide, { folio: printed })
  onTestFinished(() => {
    scene.dispose()
  })
  return scene
}

/**
 * Takes `scenes` off the page's frame loop, so their own frames write nothing
 * more.
 */
export const still = (scenes: readonly Scene[]): void => {
  scenes.forEach(loop.drop)
}

/**
 * Sets the page out as a browser would for a talk drawn on it: every face
 * loaded, every path measured as `measuring` measures it, the stage laid out
 * and styled as `laying` sets it, every canvas drawn, and what every slide
 * draws from declared on the page.
 */
export function staging(): void {
  fontsLoaded()
  measuring()
  laying()
  canvases()
  define(document.body)
}
