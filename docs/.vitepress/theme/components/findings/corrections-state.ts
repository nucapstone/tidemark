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
 * all read: the verdict shown, the one correction open, the groups folded
 * shut, the square a pointer rests on, and the rows in view.
 */
export function useCorrections() {
  const picked  = shallowRef<corrections.Verdict | null>(null)
  const opened  = shallowRef<string | null>(corrections.leading(corrections.GROUPS)?.key ?? null)
  const shut    = shallowRef<ReadonlySet<string>>(new Set())
  const seen    = shallowRef<ReadonlySet<string>>(new Set())
  const resting = ref<corrections.Correction | null>(null)
  const groups  = computed(() => corrections.shownIn(picked.value))

  /**
   * Shows one verdict alone, or brings back every verdict where it is the one
   * shown, then opens the first correction left in view where the one open
   * has left it, leaving every row folded where the reader folded them all.
   */
  const press = (verdict: corrections.Verdict): void => {
    picked.value = picked.value === verdict ? null : verdict
    const stays  = groups.value.some(group => group.corrections.some(each => each.key === opened.value))
    if (opened.value !== null && !stays) opened.value = corrections.leading(groups.value)?.key ?? null
  }

  /**
   * Opens the correction `key`, which folds the open one shut, or folds it
   * where it is the one open, then moves the page back by as far as `heading`
   * moved, so the row pressed holds its place on the screen.
   */
  const open = async (key: string, heading: HTMLElement): Promise<void> => {
    const before = heading.getBoundingClientRect().top
    opened.value = opened.value === key ? null : key
    await nextTick()
    window.scrollBy(0, heading.getBoundingClientRect().top - before)
  }

  /**
   * Opens one correction wherever it stands, clearing the verdict hiding it
   * and the group folding it, and scrolls to it once the page has laid out.
   */
  const reach = async (each: corrections.Correction, group: string): Promise<void> => {
    if (picked.value && picked.value !== each.verdict) picked.value = null
    shut.value   = toggled(shut.value, group, false)
    opened.value = each.key
    await nextTick()
    document.querySelector(`#${each.key}`)?.scrollIntoView()
  }

  return { groups, open, opened, picked, press, reach, resting, seen, shut }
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
