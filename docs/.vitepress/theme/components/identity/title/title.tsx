import { Pager, Stack }                   from '@tidemark/kit/controls'
import { useSettled }                     from '@tidemark/kit/motion'
import { tv }                             from 'tailwind-variants/lite'
import { computed, defineComponent, ref } from 'vue'

import title            from '../../../../lib/rendered/title.json' with { type: 'json' }
import { Guides }       from './guides.tsx'
import type { Reading } from './reach.ts'

/**
 * The parts of the widget, the drawing over the steps through the lengths,
 * the picked length's value in the numerals at a figure's width, and what it
 * measures in the quiet color, spaced as the page spaces its paragraphs.
 */
const PARTS = tv({
  slots: {
    base  : '@container grid gap-14',
    says  : 'text-14 text-quiet',
    value : 'font-numerals text-30/1.1 font-500 tabular-nums'
  }
})()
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
 * Next, which stop at either end. Beneath the drawing the picked length's
 * value counts to its figure, or lands at once for a reader who prefers
 * reduced motion, and a sentence says what the length measures, at one
 * height whichever length is picked.
 */
export const Title = defineComponent({
  name: 'Title',

  setup() {
    const key     = ref(KEYS[0]!)
    const reading = computed(() => readingOf(key.value))
    const counted = useSettled(() => reading.value.length)
    return () => (
      <div class={PARTS.base()}>
        <Guides reading={reading.value} />
        <Pager
          items={KEYS}
          label='Lengths'
          named={(each: string) => readingOf(each).label}
          onUpdate:shown={(shown: string) => { key.value = shown }}
          shown={key.value}
        />
        <div class={PARTS.value()}>{written(counted.value, reading.value)}</div>
        <Stack shown={key.value}>
          {{ default: () => title.readings.map(each => <p class={PARTS.says()} key={each.key}>{each.says}</p>) }}
        </Stack>
      </div>
    )
  }
})
