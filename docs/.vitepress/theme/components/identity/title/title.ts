import { Pager, Stack }                      from '@tidemark/kit/controls'
import { useSettled }                        from '@tidemark/kit/motion'
import { computed, defineComponent, h, ref } from 'vue'

import title      from '../../../../lib/rendered/title.json' with { type: 'json' }
import { Guides } from './guides.ts'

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
 * set back. A reader steps through the lengths by their dots, or by Back and
 * Next, which stop at either end. Beneath the
 * drawing the picked length's value counts to its figure, or lands at once
 * for a reader who prefers reduced motion, and a sentence says what the
 * length measures, at one height whichever length is picked.
 */
export const Title = defineComponent({
  name: 'Title',

  setup() {
    const key     = ref(KEYS[0]!)
    const reading = computed(() => readingOf(key.value))
    const counted = useSettled(() => reading.value.length)
    return () => h('div', { class: 'tm-title' }, [
      h(Guides, { picked: key.value }),
      h(Pager, {
        'items'          : KEYS,
        'label'          : 'Lengths',
        'named'          : (each: string) => readingOf(each).label,
        'onUpdate:shown' : (shown: string) => { key.value = shown },
        'shown'          : key.value
      }),
      h('div', { class: 'tm-title-value' }, written(counted.value, reading.value)),
      h(Stack, { shown: key.value }, () => title.readings.map(each =>
        h('p', { class: 'tm-title-says', key: each.key }, each.says)))
    ])
  }
})
