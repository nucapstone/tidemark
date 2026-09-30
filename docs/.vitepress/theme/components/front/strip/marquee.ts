import { type VNode, defineComponent, h, onBeforeUnmount, ref } from 'vue'

import { driving }    from '../../../../lib/shared/front/frames.ts'
import { heroStrip }  from '../../../../lib/shared/front/strip/hero.ts'
import { ENTRIES, type Entry, type Frame, type Hook, hook } from '../../../../lib/shared/front/strip/strip.ts'
import { fixed, fmt } from '../../../../lib/shared/svg.ts'
import { PAUSES }     from '../../../../lib/shared/timing.ts'
import { useDriven }  from '../../../motion.ts'
import { reaching }   from '../../../reaching.ts'
import { StripKey }   from './key.ts'

type Bead = Pin['beads'][number]

type Pin = Frame['pins'][number]

type Written = readonly [mark: Hook, name: string, of: (frame: Frame) => readonly (number | string)[]]

const beads = (read: (bead: Bead) => number) => (frame: Frame): number[] =>
  frame.pins.flatMap(pin => pin.beads.map(read))

const once = (read: (frame: Frame) => number | string) => (frame: Frame): (number | string)[] =>
  [read(frame)]

const pins = (read: (pin: Pin) => number | string) => (frame: Frame): (number | string)[] =>
  frame.pins.map(read)

/**
 * How an attribute is written where the tenth every other value takes is too
 * coarse, which an opacity is, since a fade written in tenths steps down
 * through its last few shades rather than running out.
 */
const FINER: Readonly<Record<string, (value: number | string) => string>> = {
  opacity: value => fixed(value, 2)
}
/**
 * Every mark a frame moves, by its class, beside the attribute it takes and the
 * values it reads off the frame, one for each mark of that class in the order
 * the plate declares them.
 */
const WRITTEN: readonly Written[] = [
  ['above',    'd',       once(frame => frame.chain.above)],
  ['above-at', 'd',       once(frame => frame.chain.aboveAt)],
  ['bead',     'cx',      beads(bead => bead.cx)],
  ['bead',     'cy',      beads(bead => bead.cy)],
  ['bead',     'opacity', beads(bead => bead.shown)],
  ['bead',     'r',       beads(bead => bead.r)],
  ['beam',     'opacity', once(frame => frame.shown)],
  ['below',    'd',       once(frame => frame.chain.below)],
  ['below-at', 'd',       once(frame => frame.chain.belowAt)],
  ['body',     'd',       once(frame => frame.body)],
  ['chain',    'opacity', once(frame => frame.chain.shown)],
  ['cone',     'd',       once(frame => frame.cone)],
  ['d',        'y',       once(frame => frame.chain.letters[1]!)],
  ['edge',     'd',       frame => frame.lit],
  ['fade',     'y2',      once(frame => frame.coneTo)],
  ['glow',     'd',       frame => frame.lit],
  ['h',        'y',       once(frame => frame.chain.letters[0]!)],
  ['halo',     'cy',      pins(pin => pin.y)],
  ['halo',     'opacity', pins(pin => pin.shown)],
  ['halo',     'r',       pins(pin => pin.halo)],
  ['leg',      'd',       pins(pin => pin.leg)],
  ['lit',      'opacity', once(frame => frame.shown)],
  ['pin',      'cy',      pins(pin => pin.y)],
  ['shade',    'd',       pins(pin => pin.leg)],
  ['sky',      'd',       once(frame => frame.sky)],
  ['trace',    'd',       once(frame => frame.trace)],
  ['track',    'd',       once(frame => frame.track)],
  ['wedge',    'd',       frame => frame.wedges]
]
const strip = heroStrip()
/**
 * The plate the strip is drawn on, which advances a frame at a time once it is
 * mounted and holds still while it is scrolled off the screen. Every attribute
 * the caller sets falls through to the element itself, so the plate is
 * addressed exactly as the plain element it replaced.
 */
const Plate = defineComponent({
  name: 'Plate',

  setup() {
    const face = ref<HTMLElement>()
    useDriven(() => face.value && driving(window, painting(face.value)), face)
    return (): VNode => h('div', { ref: face })
  }
})

/**
 * The entry of the strip's key a pointer rests on, whether on the key or on a
 * mark of the drawing it names, where a mark two entries share names neither.
 */
const entryAt = (target: EventTarget | null): Entry | undefined =>
  ENTRIES.find(entry => entry === reaching(target, 'entry')?.dataset.entry)

/**
 * The strip beneath the splash's hero, with the key that writes out what every
 * mark on it records. The entry a reader points at, on the key or on the
 * drawing, lights while every other entry and every other mark it names dims,
 * and the drawing keeps moving beneath it. A touch lifts off without leaving,
 * so the entry it lit stays lit until the next touch lands elsewhere on the
 * strip.
 */
export const Marquee = defineComponent({
  name: 'Marquee',

  setup() {
    const lit    = ref<Entry>()
    let settling : ReturnType<typeof setTimeout> | undefined
    const point  = (entry?: Entry): void => {
      clearTimeout(settling)
      if (entry) lit.value = entry
      else settling = setTimeout(() => { lit.value = undefined }, PAUSES.strip)
    }
    onBeforeUnmount(() => clearTimeout(settling))

    return (): VNode => h('figure', {
      class          : 'tm-strip',
      'data-lit'     : lit.value,
      onPointerleave : (event: PointerEvent) => { if (event.pointerType !== 'touch') point() },
      onPointerover  : (event: PointerEvent) => point(entryAt(event.target))
    }, [
      h(Plate, { class: 'tm-strip-plate', innerHTML: strip }),
      h('figcaption', {}, [StripKey(lit.value)])
    ])
  }
})

/**
 * What writes one frame onto the plate. The marks are gathered once, since the
 * plate is rendered from a string and nothing adds or removes one after that.
 * The first frame writes every attribute. After it, an attribute is written
 * only where its text has changed, and a mark at no opacity keeps its other
 * attributes as they stood until it shows again.
 *
 * Args:
 *   face: The element the plate was rendered into.
 */
export function painting(face: Element): (frame: Frame) => void {
  const marks   = WRITTEN.map(([mark]) => [...face.querySelectorAll(`.${hook(mark)}`)])
  const shownAt = WRITTEN.map(([mark, name]) =>
    WRITTEN.findIndex(([other, named]) => name !== 'opacity' && other === mark && named === 'opacity'))
  const wrote = WRITTEN.map((): string[] => [])
  return (frame: Frame): void => {
    const texts = WRITTEN.map(([, name, of]) => of(frame).map(FINER[name] ?? fmt))
    WRITTEN.forEach(([, name], row) => texts[row]!.forEach((text, at) => {
      const last = wrote[row]![at]
      if (text === last || (last !== undefined && texts[shownAt[row]!]?.[at] === '0')) return
      wrote[row]![at] = text
      marks[row]![at]?.setAttribute(name, text)
    }))
  }
}
