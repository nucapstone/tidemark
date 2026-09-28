import { usePreferredReducedMotion, useTransition }               from '@vueuse/core'
import { computed, defineComponent, h, ref } from 'vue'

import { CURVE, DURATIONS } from '../../lib/shared/timing.ts'
import title                from '../../lib/shared/title.json' with { type: 'json' }
import { Choice }           from '../choice.ts'
import { Guides }           from '../guides.ts'
import { pager }            from '../pager.ts'
import { Stack }            from '../stack.ts'

/**
 * One length the title is built from, as `Title.readings` writes it.
 */
type Reading = (typeof title.readings)[number]

/**
 * Each length's key, in the order a reader steps through them.
 */
const KEYS = title.readings.map(reading => reading.key)

/**
 * The length standing under `key`.
 */
const readingOf = (key: string): Reading => title.readings[KEYS.indexOf(key)]!

/**
 * A length's value as the widget writes it, counting toward the length and
 * settling on the figure the page states, or the file's two sides as the page
 * states them.
 */
const written = (counted: number, reading: Reading): string =>
  counted === reading.length || Number.isNaN(Number(reading.value)) ? reading.value : counted.toFixed(1)

/**
 * The widget on how the title is built, the title drawn with the guides of
 * one length on it at a time and the outlines that length is not read off
 * set back. A reader steps through the lengths by their dots, which are one
 * radio group, or by Back and Next, which wrap at either end. Beneath the
 * drawing the picked length's value counts to its figure, or lands at once
 * for a reader who prefers reduced motion, and a sentence says what the
 * length measures, at one height whichever length is picked.
 */
export const Title = defineComponent({
  name: 'Title',

  setup() {
    const key     = ref(KEYS[0]!)
    const motion  = usePreferredReducedMotion()
    const reading = computed(() => readingOf(key.value))
    const steps   = new Choice(key, KEYS)
    const counted = useTransition(() => reading.value.length, {
      disabled : computed(() => motion.value === 'reduce'),
      duration : DURATIONS.settle,
      easing   : CURVE
    })
    const turn = (by: number): void => {
      key.value = KEYS[(KEYS.indexOf(key.value) + by + KEYS.length) % KEYS.length]!
    }
    return () => h('div', { class: 'tm-title' }, [
      h(Guides, { picked: key.value }),
      pager({
        choice : steps,
        items  : KEYS,
        label  : 'Lengths',
        named  : each => readingOf(each).label,
        shown  : key.value,
        turn   : turn
      }),
      h('div', { class: 'tm-title-value' }, written(counted.value, reading.value)),
      h(Stack, { shown: key.value }, () => title.readings.map(each =>
        h('p', { class: 'tm-title-says', key: each.key }, each.says)))
    ])
  }
})
