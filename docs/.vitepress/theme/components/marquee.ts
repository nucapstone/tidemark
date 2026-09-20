import { type VNode, h, ref } from 'vue'

import type { Source }               from '../../lib/shared/paint.ts'
import { heroStrip }                 from '../../lib/shared/strip.ts'
import { StripKey }                  from './strip-key.ts'

/** Drawn once, because the layout renders on every route change and the strip never varies. */
const strip = heroStrip()

/** Which source the key has lit, which the drawing reads off its own root. */
const lit = ref<Source | null>(null)

/**
 * The strip beneath the splash's hero, with the key that writes out what each
 * mark records and lights that mark while it does.
 */
export const marquee = (): VNode => h('figure', { class: 'tm-strip' }, [
  h('div', {
    class      : ['tm-strip-plate', 'tr-lit'],
    'data-lit' : lit.value ?? '',
    innerHTML  : strip
  }),
  h('figcaption', {}, [h(StripKey, { lit: (name: Source | null) => { lit.value = name } })])
])
