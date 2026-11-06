import { WORDS }                                from '@tidemark/kit/chrome'
import { useEventListener, useRafFn }           from '@vueuse/core'
import { tv }                                   from 'tailwind-variants/lite'
import { useData, withBase }                    from 'vitepress'
import { defineComponent, onMounted, shallowRef } from 'vue'

import { routeOf, tablesOn } from '../../../lib/shared/data/holdings.ts'
import { ROWS }              from '../../../lib/shared/tables/drawings.ts'
import { breaking }          from './keyed.tsx'

/**
 * How far down the window a table's heading has to pass for the rail to read
 * the reader as in that table, as a share of the window's height.
 */
const LINE = 0.34

/**
 * The parts of the rail, a bar on the site's sheer surface over the raised
 * ground that stays in view just beneath the page's own bar, its stops abreast,
 * and the pill beneath them gliding to the stop of the table a reader is in.
 * Each stop holds its row's drawing over its file's name, which darkens at the
 * stop a reader is in. A phone draws every stop smaller.
 */
const PARTS = tv({
  slots: {
    drawing : '*:block *:h-auto *:w-68 *:rounded-6 *:border *:border-rule *:bg-page max-40:*:w-48',
    name    : 'bg-transparent p-0 text-center text-12 motion-safe:transition-colors max-40:text-11',
    pill    : 'absolute inset-y-6 left-6 rounded-10 border edge-link/30 bg-tint motion-safe:transition-transform motion-safe:duration-settle',

    rail: [
      'tr sticky top-under-bar z-5 mx-0 mt-16 mb-6 grid grid-cols-counted gap-6 rounded-12 border border-rule bg-sheer p-6',
      'shadow-rise'
    ],

    stop: [
      'relative grid content-start justify-items-center gap-5 rounded-10 px-4 pt-7 pb-6 text-ink no-underline',
      'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link max-40:px-2 max-40:py-5'
    ]
  },

  variants: {
    here: { false: { name: 'text-quiet' }, true: { name: 'text-ink' } }
  }
})

/**
 * The rail of the tables the page it stands on sets out one after another,
 * which the page's words follow: a stop for each table, its row's drawing over
 * its file's name, on a sheer bar that stays in view, with a pill gliding to
 * the stop of the table whose heading a reader has scrolled past last. Each
 * stop goes to its table's section. The pill stands one stop wide and moves a
 * stop and the gap past it at a time.
 */
export const TableRail = defineComponent({
  name  : 'TableRail',
  slots : WORDS,

  setup(_, { slots }) {
    const stops = tablesOn(useData().page.value.relativePath)
    const at    = shallowRef(0)
    const track = useRafFn(() => {
      const line = innerHeight * LINE
      at.value   = Math.max(0, stops.findLastIndex(table =>
        (document.querySelector(`#${CSS.escape(table.anchor)}`)?.getBoundingClientRect().top ?? Infinity) < line))
    }, { immediate: false, once: true })
    onMounted(track.resume)
    useEventListener('scroll', track.resume, { passive: true })

    return () => {
      const parts = PARTS()
      return (
        <div>
          <nav aria-label='The tables this page sets out' class={parts.rail()} style={{ '--tm-count': stops.length }}>
            <span
              aria-hidden='true'
              class={parts.pill()}
              style={{
                translate : `calc(${at.value} * (100% + var(--tm-space-6))) 0`,
                width     : `calc((100% - ${stops.length + 1} * var(--tm-space-6)) / ${stops.length})`
              }}
            />
            {stops.map((table, index) => (
              <a aria-current={at.value === index ? 'location' : undefined} class={parts.stop()} href={withBase(routeOf(table))}>
                <span aria-hidden='true' class={parts.drawing()} innerHTML={ROWS[table.schema]} />
                <code class={PARTS({ here: at.value === index }).name()}>{breaking(table.title.replace(/\.parquet$/u, ''))}</code>
              </a>
            ))}
          </nav>
          {slots.default?.()}
        </div>
      )
    }
  }
})
