import { Accordion, ToggleGroup } from '@tidemark/kit/controls'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Ref, WatchHandle } from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'

/**
 * A copy of `held` with `value` in it where `on` says so, which defaults to
 * the opposite of whether it is there.
 */
function toggled<T>(held: ReadonlySet<T>, value: T, on = !held.has(value)): Set<T> {
  const next = new Set(held)
  if (on) next.add(value)
  else next.delete(value)
  return next
}

/**
 * Builds the single-expand row accordion (preserving scroll position on toggle)
 * and the multi-expand group accordion for the corrections widget.
 */
function useAccordions(opened: Ref<string | null>, shut: Ref<ReadonlySet<string>>) {
  let anchored: { before: number, heading: HTMLElement } | null = null
  const anchor = (heading: HTMLElement): void => {
    anchored = { before: heading.getBoundingClientRect().top, heading }
  }
  const rows = new Accordion(computed({
    get : () => opened.value === null ? [] : [opened.value],
    set : next => {
      const held   = anchored
      anchored     = null
      opened.value = next[0] ?? null
      if (!held) return
      void nextTick(() => {
        window.scrollBy(0, held.heading.getBoundingClientRect().top - held.before)
      })
    }
  }), {
    ids       : { itemContent: value => `${value}-card`, itemTrigger: value => `${value}-heading` },
    loopFocus : false
  })
  const sections = new Accordion(computed({
    get : () => corrections.GROUPS.map(group => group.key).filter(key => !shut.value.has(key)),
    set : next => {
      const open = new Set(next)
      shut.value = new Set(corrections.GROUPS.map(group => group.key).filter(key => !open.has(key)))
    }
  }), { multiple: true })
  return { anchor, rows, sections }
}

/**
 * The widget's picks and its marks, which the bar, the groups, and the rows
 * all read: the verdict shown, the one correction open, the groups folded
 * shut, the square a pointer rests on, and the rows in view.
 */
export function useCorrections() {
  const picked   = shallowRef<corrections.Verdict | null>(null)
  const opened   = shallowRef<string | null>(corrections.leading(corrections.GROUPS)?.key ?? null)
  const shut     = shallowRef<ReadonlySet<string>>(new Set())
  const seen     = shallowRef<ReadonlySet<string>>(new Set())
  const resting  = ref<corrections.Correction | null>(null)
  const groups   = computed(() => corrections.shownIn(picked.value))
  const { anchor, rows, sections } = useAccordions(opened, shut)
  const verdicts = new ToggleGroup(computed({
    get : () => picked.value === null ? [] : [picked.value],
    set : next => {
      picked.value = (next[0] as corrections.Verdict | undefined) ?? null
      const stays  = groups.value.some(group => group.corrections.some(each => each.key === opened.value))
      if (opened.value !== null && !stays) opened.value = corrections.leading(groups.value)?.key ?? null
    }
  }), { deselectable: true, multiple: false })
  const reach = async (each: corrections.Correction, group: string): Promise<void> => {
    if (picked.value && picked.value !== each.verdict) picked.value = null
    shut.value   = toggled(shut.value, group, false)
    opened.value = each.key
    await nextTick()
    document.querySelector(`#${each.key}`)?.scrollIntoView()
  }
  return { anchor, groups, opened, picked, reach, resting, rows, sections, seen, shut, verdicts }
}

export type Held = ReturnType<typeof useCorrections>

/**
 * Marks in `held.seen` each row in the window beneath the pinned band,
 * observing the rows again whenever the groups shown or folded shut change
 * them.
 */
export function useSeen(held: Held, band: Readonly<Ref<HTMLElement | undefined>>): void {
  let seeing: IntersectionObserver | undefined
  let stop: WatchHandle | undefined

  onMounted(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const watching = new IntersectionObserver(entries => {
      const next = new Set(held.seen.value)
      for (const entry of entries) {
        if (entry.isIntersecting) next.add(entry.target.id)
        else next.delete(entry.target.id)
      }
      held.seen.value = next
    }, { rootMargin: `-${band.value?.offsetHeight ?? 0}px 0px 0px 0px` })
    const observe = (): void => {
      for (const each of document.querySelectorAll('article[data-verdict]')) watching.observe(each)
    }
    seeing = watching
    observe()
    stop = watch([held.groups, held.shut], () => { void nextTick(observe) })
  })
  onBeforeUnmount(() => {
    stop?.()
    seeing?.disconnect()
  })
}
