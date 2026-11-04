import { usePreferredReducedMotion }                                  from '@vueuse/core'
import { tv }                                                         from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent, onMounted, ref } from 'vue'

import { ticking }           from '../../../lib/shared/drawing/frames.ts'
import { CROWN }             from '../../../lib/shared/drawing/marks.ts'
import { type Length, tone } from '../../../lib/shared/drawing/paint.ts'
import { ARROW, footOf }     from '../../../lib/shared/drawing/schemas.ts'
import { ORBITED, WATER }    from '../../../lib/shared/network/schemas.ts'
import * as water            from '../../../lib/shared/network/water.ts'

/**
 * The water a reader moves, meaning what follows it on every frame, its
 * landing where it is headed at once, and its sending to a new place.
 */
export interface Moving {
  follow : (writer: Writer) => void
  settle : () => void
  to     : (water: number) => void
}

/**
 * One drawn drawing's moving parts, which `rig` hands the water to, in the
 * order a frame writes them.
 */
export type Writer = (water: number) => void

/**
 * A way's drawing, as wide as the room it stands in, standing on the switch's
 * own ground, so it draws no plate, no margin, and no edge of its own.
 */
const DRAWING = tv({ base: 'wide-children *:m-0 *:border-0 *:bg-transparent *:bg-none' })()

/**
 * Where the first point of a path stands down the drawing.
 */
const firstY = (path: Element): number =>
  Number(/^M\s*[-\d.]+[ ,]([-\d.]+)/u.exec(path.getAttribute('d') ?? '')?.[1])

/**
 * Sets the sea of `svg` in a group clipped at the datum, so it can shift down
 * past the datum unseen.
 */
function clipped(svg: SVGSVGElement, scope: string): Element {
  const sea  = svg.querySelector('.tr-sea')!
  const clip = document.createElementNS(svg.namespaceURI, 'clipPath')
  const keep = document.createElementNS(svg.namespaceURI, 'rect')
  const held = document.createElementNS(svg.namespaceURI, 'g')
  clip.id    = `tm-establish-datum-${scope}`
  const kept = [['x', -1000], ['y', -1000], ['width', 3000], ['height', ORBITED.datum + 1000]] as const
  for (const [name, value] of kept) keep.setAttribute(name, String(value))
  clip.append(keep)
  svg.prepend(clip)
  held.setAttribute('clip-path', `url(#${clip.id})`)
  sea.before(held)
  held.append(sea)
  return sea
}

/**
 * The line of the length `letter` that ends at the water and the place of its
 * letter, handing `shift` each head and each witness line standing at the
 * water as drawn.
 */
function lengthOf(svg: SVGSVGElement, letter: Length, shift: (node: Element) => void) {
  const group = svg.querySelector(`g.${tone(letter)}`)!
  for (const head of group.querySelectorAll('path')) {
    if (Math.abs(firstY(head) - water.HIGH) < 0.5) shift(head)
  }
  for (const witness of group.querySelectorAll('.tr-witness')) {
    if (Number(witness.getAttribute('y1')) === water.HIGH) shift(witness)
  }
  return {
    line : group.querySelector<SVGLineElement>('line:not(.tr-witness)')!,
    word : group.querySelector<SVGTextElement>('text')!.y.baseVal.getItem(0)
  }
}

/**
 * Gives `node` a scale about `pivot` down the drawing, as the transform a frame
 * sets.
 */
function stretched(svg: SVGSVGElement, node: Element, pivot: number): SVGTransform {
  const list = (node as SVGGraphicsElement).transform.baseVal
  const into = svg.createSVGTransform()
  const back = svg.createSVGTransform()
  into.setTranslate(0, pivot)
  back.setTranslate(0, -pivot)
  list.appendItem(into)
  const scale = list.appendItem(svg.createSVGTransform())
  list.appendItem(back)
  return scale
}

/**
 * Rigs one drawn drawing so the water moves through it without drawing it
 * again. The sea, its trace, the swaths' footprints, and the marks standing at
 * the water shift with it, the swaths and the cone stretch from where they
 * start, and the two lengths ending at the water and their letters are set to
 * it, each through the drawing's own transforms and lengths, so a frame writes
 * numbers and builds nothing. The drawing is drawn with its water at `HIGH`,
 * and its swaths are taken from one drawn at `LOW`, so each stretches down
 * from its longest rather than past it.
 */
function rig(svg: SVGSVGElement, low: Document, scope: string): Writer {
  const shifted: SVGTransform[] = []
  const shift                   = (node: Element | null): void => {
    if (!node) return
    shifted.push((node as SVGGraphicsElement).transform.baseVal.appendItem(svg.createSVGTransform()))
  }
  shift(clipped(svg, scope))
  shift(svg.querySelector('.tr-trace'))
  for (const footprint of svg.querySelectorAll('.tr-footprint')) shift(footprint)
  const crown  = (ORBITED.orbit?.[1] ?? 0) + CROWN
  const longer = [...low.querySelectorAll('.tr-swath')]
  const swaths = [...svg.querySelectorAll('.tr-swath')].map((swath, index) => {
    swath.setAttribute('d', longer[index]!.getAttribute('d')!)
    return stretched(svg, swath, crown)
  })
  const beam = svg.querySelector<SVGLinearGradientElement>(`[id="tr-beam-${scope}"]`)
  const deep = low.querySelector('[id^="tr-beam"]')
  if (beam && deep) beam.y2.baseVal.value = Number(deep.getAttribute('y2'))
  const cone    = stretched(svg, svg.querySelector('.tr-cone')!, water.FACE)
  const height  = lengthOf(svg, 'h', shift)
  const reading = lengthOf(svg, 'd', shift)

  // A frame walks its lists by index, so stepping through them builds no iterator.
  return (at: number): void => {
    for (let index = 0; index < shifted.length; index += 1) shifted[index]!.setTranslate(0, at - water.HIGH)
    const reach = (at - crown) / (water.LOW - crown)
    for (let index = 0; index < swaths.length; index += 1) swaths[index]!.setScale(1, reach)
    cone.setScale(1, (footOf(at) - water.FACE) / (footOf(water.HIGH) - water.FACE))
    height.line.y2.baseVal.value  = at + ARROW.overrun
    height.word.value             = (ORBITED.datum + at) / 2
    reading.line.y1.baseVal.value = at - ARROW.overrun
    reading.word.value            = (at + water.FACE) / 2
  }
}

/**
 * Eases the water toward wherever a reader sends it on one loop of the
 * browser's frames, each frame cutting the distance left by the share
 * `WATER.smooth` sets, handing each step to every writer, and stopping once it
 * has settled. A reader who prefers reduced motion meets the water where it is
 * sent, and `settle` lands it there at once, as a hidden switch does.
 */
export function useWater(start: number): Moving {
  const reduced           = usePreferredReducedMotion()
  const writers: Writer[] = []
  let current             = start
  let target              = start
  const write             = (): void => {
    for (let index = 0; index < writers.length; index += 1) writers[index]!(current)
  }
  const loop = ticking(seconds => {
    current += (target - current) * (1 - Math.exp(-seconds / WATER.smooth))
    if (Math.abs(target - current) < 0.03) current = target
    write()
    if (current === target) loop.stop()
  })
  const settle = (): void => {
    loop.stop()
    current = target
    write()
  }
  return {
    follow : writer => {
      writers.push(writer)
      writer(current)
    },
    settle : settle,
    to     : at => {
      target = at
      if (reduced.value === 'reduce') settle()
      else loop.start()
    }
  }
}

/**
 * One way's drawing, drawn once with its water high and rigged, its swaths
 * read from the same drawing with its water low.
 */
export const WayDrawing = defineComponent({
  name  : 'WayDrawing',
  props : {
    follow : { required: true, type: Function as PropType<(writer: Writer) => void> },
    scope  : { required: true, type: String },
    way    : { required: true, type: String as PropType<water.WayName> }
  },

  setup(props) {
    const markup = water.drawnAt(water.HIGH, props.way, props.scope)
    const root   = ref<HTMLElement>()
    onMounted(() => {
      const drawn = water.drawnAt(water.LOW, props.way, props.scope)
      const low   = new DOMParser().parseFromString(drawn, 'image/svg+xml')
      props.follow(rig(root.value!.querySelector('svg')!, low, props.scope))
    })
    return (): VNode => <div class={DRAWING} innerHTML={markup} ref={root} />
  }
})
