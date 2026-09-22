import { type VNode, defineComponent, h, onMounted, onUnmounted, ref } from 'vue'

import { driving }                    from '../../lib/shared/frames.ts'
import { heroStrip }                    from '../../lib/shared/hero.ts'
import { BEADS, type Frame }            from '../../lib/shared/strip.ts'
import { fmt }                            from '../../lib/shared/svg.ts'
import { StripKey }                       from './strip-key.ts'

/** Drawn once, because the layout renders on every route change and the plate never varies. */
const strip = heroStrip()

/** Writes one value onto a mark, where a number takes the drawing's own rounding. */
const set = (node: Element | undefined | null, name: string, value: number | string): void =>
  node?.setAttribute(name, typeof value === 'number' ? fmt(value) : value)

/** Every mark of one name on the plate, gathered once since nothing adds or removes one. */
const all = <T extends Element>(face: Element, mark: string): T[] =>
  [...face.querySelectorAll<T>(mark)]

const one = (face: Element, mark: string): Element | null => face.querySelector(mark)

/** What writes the water, the beam crossing above it, and the cone the gauge reads down. */
function writingScene(face: Element): (frame: Frame) => void {
  const beam   = one(face, '.tm-beam')
  const body   = one(face, '.tm-body')
  const cone   = one(face, '.tm-cone')
  const edges  = all(face, '.tm-edge')
  const glows  = all(face, '.tm-glow')
  const fade   = one(face, '.tm-fade')
  const shine  = one(face, '.tm-lit')
  const sky    = one(face, '.tm-sky')
  const trace  = one(face, '.tm-trace')
  const track  = one(face, '.tm-track')
  const wedges = all(face, '.tm-wedge')

  return (frame: Frame): void => {
    set(body, 'd', frame.body)
    set(sky, 'd', frame.sky)
    set(trace, 'd', frame.trace)
    set(track, 'd', frame.track)
    set(beam, 'opacity', frame.shown)
    set(shine, 'opacity', frame.shown)
    set(cone, 'd', frame.cone)
    set(fade, 'y2', frame.coneTo)
    frame.wedges.forEach((d, index) => set(wedges[index], 'd', d))
    frame.lit.forEach((d, index) => {
      set(edges[index], 'd', d)
      set(glows[index], 'd', d)
    })
  }
}

/** What writes each place its leg, the pin at its reading, and the beads it ran out. */
function writingPlaces(face: Element): (frame: Frame) => void {
  const beads  = all(face, '.tm-bead')
  const halos  = all(face, '.tm-halo')
  const legs   = all(face, '.tm-leg')
  const pins   = all(face, '.tm-pin')
  const shades = all(face, '.tm-shade')

  return (frame: Frame): void => {
    frame.pins.forEach((pin, place) => {
      set(shades[place], 'd', pin.leg)
      set(legs[place], 'd', pin.leg)
      set(pins[place], 'cy', pin.y)
      set(halos[place], 'cy', pin.y)
      set(halos[place], 'r', pin.halo)
      set(halos[place], 'opacity', pin.shown)
      pin.beads.forEach((bead, step) => {
        const mark = beads[place * BEADS + step]
        set(mark, 'cx', bead.cx)
        set(mark, 'cy', bead.cy)
        set(mark, 'r', bead.r)
        set(mark, 'opacity', bead.shown)
      })
    })
  }
}

/** What writes the three lengths called out beside the dock. */
function writingCallout(face: Element): (frame: Frame) => void {
  const above   = one(face, '.tm-above')
  const aboveAt = one(face, '.tm-above-at')
  const below   = one(face, '.tm-below')
  const belowAt = one(face, '.tm-below-at')
  const chain   = one(face, '.tm-chain')
  const down    = one(face, '.tm-d')
  const up      = one(face, '.tm-h')

  return (frame: Frame): void => {
    set(chain, 'opacity', frame.chain.shown)
    set(above, 'd', frame.chain.above)
    set(aboveAt, 'd', frame.chain.aboveAt)
    set(below, 'd', frame.chain.below)
    set(belowAt, 'd', frame.chain.belowAt)
    set(up, 'y', frame.chain.letters[0]!)
    set(down, 'y', frame.chain.letters[1]!)
  }
}

/**
 * What writes one frame onto the plate. The marks are gathered once, since the
 * plate is rendered from a string and nothing adds or removes one after that.
 *
 * Args:
 *   face : The element the plate was rendered into.
 */
export function painting(face: Element): (frame: Frame) => void {
  const writing = [writingScene, writingPlaces, writingCallout].map(make => make(face))
  return (frame: Frame): void => {
    for (const write of writing) write(frame)
  }
}

/**
 * The plate the strip is drawn on, which advances a frame at a time once it is
 * mounted. Every attribute the caller sets lands on the element itself, so the
 * plate is addressed exactly as the plain element it replaced.
 */
const Plate = defineComponent({
  inheritAttrs : false,
  name         : 'Plate',

  setup(_props, { attrs }) {
    const face = ref<Element | null>(null)

    onMounted(() => {
      const plate = face.value
      if (!plate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const drive = driving(window, painting(plate))
      drive.start()
      onUnmounted(drive.stop)
    })

    return (): VNode => h('div', { ...attrs, ref: face })
  }
})

/**
 * The strip beneath the splash's hero, with the key that writes out what every
 * mark on it records. The drawing is rendered at rest and then advanced a frame
 * at a time, so a reader who asks for reduced motion keeps the resting frame
 * with every reading already on it.
 */
export const marquee = (): VNode => h('figure', { class: 'tm-strip' }, [
  h(Plate, { class: 'tm-strip-plate', innerHTML: strip }),
  h('figcaption', {}, [StripKey()])
])
