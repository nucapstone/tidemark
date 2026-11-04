import { Reach, WORDS, aroundTable, everyValue } from '@tidemark/kit/chrome'
import { Stack }                                 from '@tidemark/kit/controls'
import { tv }                                    from 'tailwind-variants/lite'
import { type VNode, defineComponent, ref, shallowRef, watch, watchEffect } from 'vue'

import * as parts   from '../../../lib/shared/offset/parts.ts'
import { WAITS }    from '../../../lib/shared/offset/plays.ts'
import { Told }     from '../../../lib/shared/offset/told.ts'
import * as playing from './playing.ts'

/**
 * The drawing at each of its layouts, drawn once for every page that sets it.
 */
const DRAWN = { narrow: new Told('narrow').drawn, wide: new Told('wide').drawn }
/**
 * The widget's parts: the sentence the drawing leads with, over the drawing
 * at its wide layout, which gives way to its narrow one where the column runs
 * narrow, over a card reading out the part a reader points at, and a line
 * naming the sources the drawing reads.
 */
const PARTS = tv({
  slots: {
    base    : '@container grid gap-12',
    card    : 'border-t border-t-rule pt-10 text-15/1.4 text-ink',
    drawing : 'select-none',
    lead    : 'm-0 text-16/1.55 text-ink',
    narrow  : 'hidden @max-460:block',
    sources : 'text-13/1.4 text-quiet',
    wide    : '@max-460:hidden'
  }
})()
/**
 * The keys whose press picks the part the focus is on, as a press of a button
 * does.
 */
const PRESSES = new Set([' ', 'Enter'])
/**
 * The key a part a reader reaches is drawn under, none while the drawing rests.
 */
const REST = 'rest'
/**
 * How many lines each part reveals while a reader holds it, under its key.
 */
const REVEALED = new Map(Object.entries(parts.REVEALS).map(([key, lines]) => [key, lines.length]))
/**
 * What the card says while the drawing rests, and of each part a reader
 * reaches.
 */
const SAID = [
  {
    key  : REST,
    says : 'Point at a part of the drawing, or move to it with the Tab key, to read what it shows. '
         + parts.REPLAY.says
  },
  ...parts.PARTS
]

/**
 * Marks each part of `root` as `reach` and `revealing` leave it: pressed where
 * a reader picked it, set back while another part is shown, lit while it is
 * shown, and each of its words shown once its turn in the sequence comes.
 */
function marked(root: HTMLElement | undefined, reach: Reach<string>, { count, key }: playing.Revealing): void {
  const shown = reach.shown.value
  for (const part of root?.querySelectorAll<SVGElement>('[data-part]') ?? []) {
    const at = part.dataset.part
    part.setAttribute('aria-pressed', String(reach.picked.value === at))
    part.toggleAttribute('data-dim', shown !== REST && shown !== at)
    part.toggleAttribute('data-lit', shown === at)
  }
  for (const item of root?.querySelectorAll<SVGElement>('[data-reveal]') ?? [])
    item.toggleAttribute('data-shown', item.dataset.reveal === key.value
      && Number(item.dataset.order) < count.value)
}

/**
 * The key of the part an event reached, or null where it reached none.
 */
const reached = (event: Event): string | null =>
  (event.target as Element | null)?.closest<SVGElement>('[data-part]')?.dataset.part ?? null

/**
 * Sets each moving part of `root` where `stage` leaves it, every part of a
 * later step held where it comes in from, without the motion between where it
 * stood and there when `snapping`, since a play starting over sets every part
 * back at once.
 */
function staged(root: HTMLElement, stage: number, snapping: boolean): void {
  const moving = root.querySelectorAll<SVGElement>('[data-step]')
  for (const part of moving) {
    const ahead = Number(part.dataset.step) > stage
    if (snapping) part.style.transition = 'none'
    part.toggleAttribute('data-ahead', ahead)
    if (part.dataset.lift) part.style.transform = ahead ? `translateY(${part.dataset.lift}px)` : ''
  }
  if (!snapping) return
  // Reading the box applies the held places before each part takes its motion back.
  root.getBoundingClientRect()
  for (const part of moving) part.style.transition = ''
}

/**
 * The NAVD 88 Offset's drawing, laid out at the width of the column, over a
 * card that reads out the part a reader points at, focuses, or presses, every
 * other part set back while one is shown, and the card holding one height
 * whichever part it reads. A pointer holds a part once it rests on it for
 * `PAUSES.hold`, so a pointer crossing the drawing moves nothing, and the
 * words the part leaves off then come in one after another. The reading
 * rises and is carried onto NAVD 88 once as the drawing comes into view and
 * again on a press of the reading. The table of the offsets the drawing
 * stands over stays folded shut beneath it.
 */
export const NavdOffset = defineComponent({
  name  : 'NavdOffset',
  slots : WORDS,

  setup(_, { slots }) {
    const reach     = new Reach(shallowRef<string>(REST))
    const drawing   = ref<HTMLElement>()
    const motion    = playing.usePlaying(WAITS, drawing)
    const revealing = playing.useRevealing(reach.shown, REVEALED)
    const aiming    = playing.useAiming(reach)
    watch(motion.stage, (stage, before) => {
      if (drawing.value) staged(drawing.value, stage, stage < before)
    }, { flush: 'post' })
    watchEffect(() => { marked(drawing.value, reach, revealing) }, { flush: 'post' })
    const picking = (event: Event): void => {
      const key = reached(event)
      reach.picked.value = key ?? REST
      if (key === parts.REPLAY.key) motion.again()
    }
    const holding = (event: Event): void => {
      const key = reached(event)
      if (key) reach.hold(key)
    }
    return (): VNode => {
      const { after, before, table } = aroundTable(slots.default)
      return (
        <figure class={PARTS.base()}>
          <p class={PARTS.lead()}>{parts.LEAD}</p>
          <div
            class={PARTS.drawing()}
            onClick={picking}
            onFocusin={holding}
            onFocusout={reach.release}
            onKeydown={(event: KeyboardEvent) => { if (PRESSES.has(event.key)) picking(event) }}
            onPointerleave={aiming.leave}
            onPointerover={(event: Event) => { aiming.aim(reached(event)) }}
            ref={drawing}
          >
            <div class={PARTS.wide()} innerHTML={DRAWN.wide} />
            <div class={PARTS.narrow()} innerHTML={DRAWN.narrow} />
          </div>
          <Stack aria-live='polite' class={PARTS.card()} shown={reach.shown.value}>
            {{ default: () => SAID.map(part => <p key={part.key}>{part.says}</p>) }}
          </Stack>
          <figcaption class={PARTS.sources()}>{[...before, ...after]}</figcaption>
          {everyValue(table)}
        </figure>
      )
    }
  }
})
