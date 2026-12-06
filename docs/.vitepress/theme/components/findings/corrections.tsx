import { everyValue, usePinned } from '@tidemark/kit/chrome'
import { defineComponent, onBeforeUnmount, onMounted, ref } from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'
import { PARTS, barOf, section } from './corrections-parts.tsx'
import { useCorrections }        from './corrections-state.ts'

/**
 * The corrections widget: a band of bars, one per verdict, pinned beneath the
 * site's own bars as the page scrolls, over each group of corrections as rows
 * a reader opens, with the page's table folded shut beneath. A press on a bar
 * shows its verdict alone and a Command press adds it, while the keys beside
 * the bars open or fold every row.
 */
export const Corrections = defineComponent({
  name: 'Corrections',

  setup(_, { slots }) {
    const held    = useCorrections()
    const band    = ref<HTMLElement>()
    const pin     = usePinned(band)
    const counted = corrections.counts()
    let seeing: IntersectionObserver | undefined

    onMounted(() => {
      if (typeof IntersectionObserver === 'undefined') return
      seeing = new IntersectionObserver(entries => {
        const next = new Set(held.seen.value)
        for (const entry of entries) {
          if (entry.isIntersecting) next.add(entry.target.id)
          else next.delete(entry.target.id)
        }
        held.seen.value = next
      }, { rootMargin: `-${band.value?.offsetHeight ?? 0}px 0px 0px 0px` })
      for (const each of document.querySelectorAll('details[data-verdict]')) seeing.observe(each)
    })
    onBeforeUnmount(() => { seeing?.disconnect() })

    return () => {
      const parts   = PARTS({ stuck: pin.stuck.value })
      const resting = held.resting.value
      return (
        <div class={parts.base()}>
          <div class={parts.band()} ref={band} style={{ top: `${pin.top.value}px` }}>
            <p class={parts.hint()}>
              Press a verdict to show only its corrections, Command-press another to add it, and press either again
              to let it go
            </p>
            <div class={parts.side()}>
              <div class={parts.chart()}>{corrections.VERDICTS.map(verdict => barOf(held, verdict, counted))}</div>
              <div class={parts.folds()} role='group' aria-label='Rows'>
                <button class={parts.fold()} type='button' onClick={() => { held.fold(true) }}>Expand all</button>
                <button class={parts.fold()} type='button' onClick={() => { held.fold(false) }}>Collapse all</button>
              </div>
            </div>
            <p aria-live='polite' class={parts.caption()}>
              {resting
                ? `${resting.name}, ${corrections.WORDS[resting.verdict]}`
                : `${held.seen.value.size} corrections in view, ringed above. Press a square to go to it`}
            </p>
          </div>
          {held.groups.value.map((group, index) => section(held, group, index))}
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})
