import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Ref, WatchHandle } from 'vue'

import * as corrections from '../../../lib/shared/findings/corrections.ts'

/**
 * A copy of `held` with `value` in it where `on` says so, which defaults to
 * the opposite of whether it is there.
 */
export function toggled<T>(held: ReadonlySet<T>, value: T, on = !held.has(value)): Set<T> {
  const next = new Set(held)
  if (on) next.add(value)
  else next.delete(value)
  return next
}

/**
 * The widget's picks and its marks, which the bar, the groups, and the rows
 * all read: the verdicts shown, the corrections open, the groups folded shut,
 * the square a pointer rests on, and the rows in view.
 */
export function useCorrections() {
  const picked  = shallowRef<ReadonlySet<corrections.Verdict>>(new Set())
  const opened  = shallowRef<ReadonlySet<string>>(new Set())
  const shut    = shallowRef<ReadonlySet<string>>(new Set())
  const seen    = shallowRef<ReadonlySet<string>>(new Set())
  const resting = ref<corrections.Correction | null>(null)
  const groups  = computed(() => corrections.shownIn(picked.value))

  /**
   * A plain press shows one verdict alone, or removes it where it is the one
   * shown, and a Command or Control press adds or removes it.
   */
  const press = (verdict: corrections.Verdict, add: boolean): void => {
    if (add) picked.value = toggled(picked.value, verdict)
    else picked.value = picked.value.size === 1 && picked.value.has(verdict) ? new Set() : new Set([verdict])
  }

  const fold = (open: boolean): void => {
    shut.value   = new Set()
    opened.value = new Set(open ? groups.value.flatMap(group => group.corrections.map(each => each.key)) : [])
  }

  /**
   * Opens one correction wherever it stands, clearing the verdicts hiding it
   * and the group folding it, and scrolls to it once the page has laid out.
   */
  const reach = async (each: corrections.Correction, group: string): Promise<void> => {
    if (picked.value.size > 0 && !picked.value.has(each.verdict)) picked.value = new Set()
    shut.value   = toggled(shut.value, group, false)
    opened.value = toggled(opened.value, each.key, true)
    await nextTick()
    document.querySelector(`#${each.key}`)?.scrollIntoView()
  }

  return { fold, groups, opened, picked, press, reach, resting, seen, shut }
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
      for (const each of document.querySelectorAll('details[data-verdict]')) watching.observe(each)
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
