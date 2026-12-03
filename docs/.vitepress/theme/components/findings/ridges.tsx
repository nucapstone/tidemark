import { WORDS, everyValue }                          from '@tidemark/kit/chrome'
import type { Ref, Slots, VNode }                     from 'vue'
import { defineComponent }                            from 'vue'

import * as ridges             from '../../../lib/shared/findings/ridges.ts'
import { LOOK }                from '../../shared/drawn.tsx'
import { useFrame }            from './reaches.ts'
import { barOf }               from './ridgebar.tsx'
import { groupOf }             from './ridgedraw.tsx'
import { CAPTION, PARTS, type Frame } from './ridgeset.ts'

/**
 * The figure: its title, its caption, the bar, and the three groups, over
 * the table folded beneath it.
 */
const figured = (frame: Frame, box: Ref<HTMLElement | undefined>, slots: Slots): VNode => (
  <div class={LOOK.base()} data-visual='ridges' ref={box} style={{ marginTop: '0' }}>
    <section class={[LOOK.chart(), PARTS.plate()]}>
      <div class='flex min-w-0 items-baseline justify-between gap-12'>
        <p class={PARTS.topic()} style={frame.is ? { fontSize: 'var(--tm-text-15)' } : {}}>Every pass at each gauge, piled by residual</p>
        <span class={PARTS.cap()}>cm</span>
      </div>
      <p class={PARTS.hint()}>{CAPTION}</p>
      {barOf(frame)}
      <div class='grid gap-28'>{ridges.GROUPS.map(each => groupOf(frame, each))}</div>
    </section>
    {everyValue(slots.default)}
  </div>
)

/**
 * Every gauge's passes piled by residual into a ridge on its group's scale. A
 * gauge a reader points at, tabs to, or taps comes forward in the ink while
 * the others flatten, with its figures and its place on the coast in the one
 * bar over every group, and a press on the bar opens the key.
 */
export const Ridges = defineComponent({
  name  : 'Ridges',
  slots : WORDS,

  setup(_, { slots }) {
    const { box, frame } = useFrame()
    return () => figured(frame(), box, slots)
  }
})
