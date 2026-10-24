import { useEventListener } from '@vueuse/core'
import { useData, withBase } from 'vitepress'
import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef } from 'vue'

import { routeOf, tablesOn } from '../../../lib/shared/holdings.ts'
import { ROWS }              from '../../../lib/shared/tables/drawings.ts'
import { WORDS }             from '../../controls/values.ts'
import { breaking }          from './keyed.ts'

/**
 * How far down the window a table's heading has to pass for the rail to read
 * the reader as in that table, as a share of the window's height.
 */
const LINE = 0.34

/**
 * The rail of the tables the page it stands on sets out one after another,
 * which the page's words follow: a stop for each table, its row's drawing over
 * its file's name, on an opaque bar that stays in view, with a pill gliding to
 * the stop of the table whose heading a reader has scrolled past last. Each
 * stop goes to its table's section.
 */
export const TableRail = defineComponent({
  name  : 'TableRail',
  slots : WORDS,

  setup(_, { slots }) {
    const stops = tablesOn(useData().page.value.relativePath)
    const at    = shallowRef(0)
    let frame   = 0

    const track = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const line = innerHeight * LINE
        at.value   = Math.max(0, stops.findLastIndex(table =>
          (document.querySelector(`#${CSS.escape(table.anchor)}`)?.getBoundingClientRect().top ?? Infinity) < line))
      })
    }
    onMounted(track)
    onBeforeUnmount(() => { cancelAnimationFrame(frame) })
    useEventListener('scroll', track, { passive: true })

    return () => h('div', { class: 'tm-rail-host' }, [
      h('nav', {
        'aria-label' : 'The tables this page sets out',
        'class'      : ['tr', 'tm-rail'],
        'style'      : { '--tm-rail-at': at.value, '--tm-rail-stops': stops.length }
      }, [
        h('span', { 'aria-hidden': 'true', 'class': 'tm-rail-pill' }),
        ...stops.map((table, index) => h('a', {
          'aria-current' : at.value === index ? 'location' : undefined,
          'class'        : ['tm-rail-stop', { 'tm-rail-here': at.value === index }],
          'href'         : withBase(routeOf(table))
        }, [
          h('span', { 'aria-hidden': 'true', 'class': 'tm-rail-drawing', 'innerHTML': ROWS[table.schema] }),
          h('code', breaking(table.title.replace(/\.parquet$/u, '')))
        ]))
      ]),
      slots.default?.()
    ])
  }
})
