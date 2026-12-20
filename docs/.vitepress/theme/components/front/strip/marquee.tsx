import { Lighting }                                     from '@tidemark/kit/chrome'
import { fixed, fmt }                                   from '@tidemark/kit/drawing'
import { useDriven }                                    from '@tidemark/kit/motion'
import { tv }                                           from 'tailwind-variants/lite'
import { type VNode, defineComponent, ref, watchEffect } from 'vue'

import { driving }                              from '../../../../lib/shared/drawing/frames.ts'
import { heroStrip }                            from '../../../../lib/shared/front/strip/hero.ts'
import { ENTRIES, type Frame, type Hook, hook } from '../../../../lib/shared/front/strip/strip.ts'
import { StripKey }                             from '../../../shared/readings.tsx'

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
  ['above',    'd',         once(frame => frame.chain.above)],
  ['above-at', 'd',         once(frame => frame.chain.aboveAt)],
  ['bead',     'cx',        beads(bead => bead.cx)],
  ['bead',     'cy',        beads(bead => bead.cy)],
  ['bead',     'opacity',   beads(bead => bead.shown)],
  ['bead',     'r',         beads(bead => bead.r)],
  ['beam',     'opacity',   once(frame => frame.shown)],
  ['below',    'd',         once(frame => frame.chain.below)],
  ['below-at', 'd',         once(frame => frame.chain.belowAt)],
  ['body',     'd',         once(frame => frame.body)],
  ['chain',    'opacity',   once(frame => frame.chain.shown)],
  ['cone',     'd',         once(frame => frame.cone)],
  ['d',        'y',         once(frame => frame.chain.letters[1]!)],
  ['edge',     'd',         frame => frame.lit],
  ['fade',     'y2',        once(frame => frame.coneTo)],
  ['glow',     'd',         frame => frame.lit],
  ['h',        'y',         once(frame => frame.chain.letters[0]!)],
  ['halo',     'cy',        pins(pin => pin.y)],
  ['halo',     'opacity',   pins(pin => pin.shown)],
  ['halo',     'r',         pins(pin => pin.halo)],
  ['lantern',  'transform', frame => frame.lanterns],
  ['leg',      'd',         pins(pin => pin.leg)],
  ['lit',      'opacity',   once(frame => frame.shown)],
  ['pin',      'cy',        pins(pin => pin.y)],
  ['shade',    'd',         pins(pin => pin.leg)],
  ['sky',      'd',         once(frame => frame.sky)],
  ['trace',    'd',         once(frame => frame.trace)],
  ['track',    'd',         once(frame => frame.track)],
  ['wedge',    'd',         frame => frame.wedges]
]
const strip = heroStrip()
/**
 * The strip's parts, a band as wide as the window beneath the splash's hero,
 * the plate laying the sheer surface across it, whose drawing fades out short
 * of the first place the pass reads, so every place stands at full strength,
 * and the key in the default theme's home column, which First Soundings, the
 * pier, and the team below it stand in, its tiles five abreast where the
 * window has room for them and the three lengths above the pass's two where it
 * runs narrower. While a reader points at an entry, every mark the key names
 * but that entry's dims, as the catalog's map dims a gauge, and the water,
 * the datum, and the dock stand as they are.
 */
const PARTS = tv({
  slots: {
    base: 'mx-bleed mt-0 mb-56 flex w-window flex-col gap-24',

    caption: [
      'mx-auto box-border w-full max-w-1280 px-24 40:px-48 60:px-64',
      '48:max-80:*:grid-cols-6 80:*:grid-cols-5'
    ],

    plate: [
      'wide-children *:fade-x',
      '**:data-dim:opacity-22 **:data-entry:motion-safe:transition-opacity'
    ]
  }
})()

/**
 * The sheer surface the plate lays across the whole window, easing it in above
 * the drawing and out below it, so the water fades behind the drawing rather
 * than stopping at an edge, while the key's tiles beneath it stand on bubbles
 * of their own.
 */
const SHEER = {
  borderImageOutset : 'var(--tm-space-24) var(--tm-window)',
  borderImageSlice  : '0 fill',
  borderImageSource : 'linear-gradient(transparent, var(--tm-sheer, var(--vp-c-bg)) var(--tm-space-24) '
                    + 'calc(100% - var(--tm-space-24)), transparent)'
}

/**
 * Whether `mark` dims while a reader points at the entry `lit`, which it does
 * where it names no such entry among the entries it names.
 */
const dims = (mark: SVGElement, lit?: string): boolean =>
  lit !== undefined && !mark.dataset.entry!.split(' ').includes(lit)

/**
 * The plate the strip is drawn on, which advances a frame at a time once it is
 * mounted and holds still while it is scrolled off the screen, and which marks
 * as dimmed every mark naming an entry other than the one a reader points at.
 *
 * Args:
 *   drawn : The markup of the strip the plate holds.
 *   lit   : The entry a reader points at on the key.
 */
const Plate = defineComponent({
  name: 'Plate',

  props: {
    drawn : { required: true, type: String },
    lit   : { default: undefined, type: String }
  },

  setup(props) {
    const face = ref<HTMLElement>()
    useDriven(() => face.value && driving(window, painting(face.value)), face)
    watchEffect(() => {
      for (const mark of face.value?.querySelectorAll<SVGElement>('[data-entry]') ?? []) {
        mark.toggleAttribute('data-dim', dims(mark, props.lit))
      }
    })
    return (): VNode => <div innerHTML={props.drawn} ref={face} />
  }
})

/**
 * The strip beneath the splash's hero, with the key that writes out what every
 * mark on it records. The entry a reader points at on the key lights while
 * every other entry and every other mark it names dims, and the drawing keeps
 * moving beneath it.
 */
export const Marquee = defineComponent({
  name: 'Marquee',

  setup() {
    const lighting = new Lighting(ENTRIES)

    return (): VNode => (
      <figure class={PARTS.base()} data-lit={lighting.lit.value}>
        <Plate class={PARTS.plate()} drawn={strip} lit={lighting.lit.value} style={SHEER} />
        <figcaption {...lighting.keyed} class={PARTS.caption()}>{StripKey(lighting.lit.value)}</figcaption>
      </figure>
    )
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
