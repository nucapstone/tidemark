import { type VNode, defineComponent, h, ref } from 'vue'

import { driving }    from '../../lib/shared/frames.ts'
import { heroStrip }  from '../../lib/shared/hero.ts'
import { type Frame } from '../../lib/shared/strip.ts'
import { fmt }        from '../../lib/shared/svg.ts'
import { useDriven }  from '../motion.ts'
import { StripKey }   from './strip-key.ts'

type Pin = Frame['pins'][number]

type Bead = Pin['beads'][number]

type Written = readonly [mark: string, name: string, of: (frame: Frame) => readonly (number | string)[]]

const beads = (read: (bead: Bead) => number) => (frame: Frame): number[] =>
  frame.pins.flatMap(pin => pin.beads.map(read))

const once = (read: (frame: Frame) => number | string) => (frame: Frame): (number | string)[] =>
  [read(frame)]

const pins = (read: (pin: Pin) => number | string) => (frame: Frame): (number | string)[] =>
  frame.pins.map(read)

/**
 * Every mark a frame moves, by its class, beside the attribute it takes and
 * the values it reads off the frame, one for each mark of that class in the
 * order the plate declares them.
 */
const WRITTEN: readonly Written[] = [
  ['tm-above',    'd',       once(frame => frame.chain.above)],
  ['tm-above-at', 'd',       once(frame => frame.chain.aboveAt)],
  ['tm-bead',     'cx',      beads(bead => bead.cx)],
  ['tm-bead',     'cy',      beads(bead => bead.cy)],
  ['tm-bead',     'opacity', beads(bead => bead.shown)],
  ['tm-bead',     'r',       beads(bead => bead.r)],
  ['tm-beam',     'opacity', once(frame => frame.shown)],
  ['tm-below',    'd',       once(frame => frame.chain.below)],
  ['tm-below-at', 'd',       once(frame => frame.chain.belowAt)],
  ['tm-body',     'd',       once(frame => frame.body)],
  ['tm-chain',    'opacity', once(frame => frame.chain.shown)],
  ['tm-cone',     'd',       once(frame => frame.cone)],
  ['tm-d',        'y',       once(frame => frame.chain.letters[1]!)],
  ['tm-edge',     'd',       frame => frame.lit],
  ['tm-fade',     'y2',      once(frame => frame.coneTo)],
  ['tm-glow',     'd',       frame => frame.lit],
  ['tm-h',        'y',       once(frame => frame.chain.letters[0]!)],
  ['tm-halo',     'cy',      pins(pin => pin.y)],
  ['tm-halo',     'opacity', pins(pin => pin.shown)],
  ['tm-halo',     'r',       pins(pin => pin.halo)],
  ['tm-leg',      'd',       pins(pin => pin.leg)],
  ['tm-lit',      'opacity', once(frame => frame.shown)],
  ['tm-pin',      'cy',      pins(pin => pin.y)],
  ['tm-shade',    'd',       pins(pin => pin.leg)],
  ['tm-sky',      'd',       once(frame => frame.sky)],
  ['tm-trace',    'd',       once(frame => frame.trace)],
  ['tm-track',    'd',       once(frame => frame.track)],
  ['tm-wedge',    'd',       frame => frame.wedges]
]
const strip = heroStrip()

/**
 * The plate the strip is drawn on, which advances a frame at a time once it is
 * mounted. Every attribute the caller sets falls through to the element itself,
 * so the plate is addressed exactly as the plain element it replaced.
 */
const Plate = defineComponent({
  name : 'Plate',

  setup() {
    const face = ref<Element>()
    useDriven(() => face.value && driving(window, painting(face.value)))
    return (): VNode => h('div', { ref: face })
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

/**
 * What writes one frame onto the plate. The marks are gathered once, since the
 * plate is rendered from a string and nothing adds or removes one after that.
 *
 * Args:
 *   face : The element the plate was rendered into.
 */
export function painting(face: Element): (frame: Frame) => void {
  const marks = WRITTEN.map(([mark]) => [...face.querySelectorAll(`.${mark}`)])
  return (frame: Frame): void => {
    WRITTEN.forEach(([, name, of], row) => of(frame).forEach((value, at) =>
      marks[row]![at]?.setAttribute(name, typeof value === 'number' ? fmt(value) : value)))
  }
}
