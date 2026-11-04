import type { Reach }                           from '@tidemark/kit/chrome'
import { PAUSES }                                from '@tidemark/kit/drawing'
import { useMotion }                             from '@tidemark/kit/motion'
import { useElementVisibility, useTimeoutFn }    from '@vueuse/core'
import { type Ref, onMounted, shallowRef, watch } from 'vue'

/**
 * Where a pointer is heading across a drawing's parts, which holds a part only
 * once the pointer has rested on it for `PAUSES.hold`, so a pointer crossing a
 * part on its way elsewhere moves nothing.
 */
export interface Aiming {
  aim   : (key: string | null) => void
  leave : () => void
}

/**
 * Where a drawing's motion stands, meaning the step it has reached, every part
 * of a later step held where it comes in from, and what plays it again from
 * the first step.
 */
export interface Playing {
  again : () => void
  stage : Readonly<Ref<number>>
}

/**
 * How far a reader's hold on a part has revealed the words it leaves off,
 * meaning the part held and how many of its words are in, which a press of
 * no part lets go.
 */
export interface Revealing {
  count : Readonly<Ref<number>>
  key   : Readonly<Ref<string | null>>
}

/**
 * Holds the part a pointer rests on in `reach`, once it has rested there for
 * `PAUSES.hold`, and lets go of it as `reach` does once the pointer crosses
 * onto no part or leaves the drawing.
 */
export function useAiming(reach: Reach<string>): Aiming {
  const resting = useTimeoutFn((key: string) => { reach.hold(key) }, PAUSES.hold, { immediate: false })
  let aimed: string | null = null
  return {
    aim: key => {
      if (key === aimed) return
      aimed = key
      resting.stop()
      if (key === null) reach.release()
      else resting.start(key)
    },
    leave: () => {
      aimed = null
      resting.stop()
      reach.release()
    }
  }
}

/**
 * Plays a drawing's motion once as `drawing` first comes into view, waiting
 * `steps[k]` milliseconds before step `k + 1`, and again from the first step
 * when `again` is called. The drawing rests on its last step from the start
 * and wherever the site's drawings hold, so a reader who prefers reduced
 * motion, or one who paused the site's drawings, meets it still, and a pause
 * in the middle of a play lands it on its last step.
 */
export function usePlaying(steps: readonly number[], drawing: Ref<HTMLElement | undefined>): Playing {
  const { paused } = useMotion()
  const last       = steps.length
  const stage      = shallowRef(last)
  const seen       = useElementVisibility(drawing, { once: true })
  const stepping   = useTimeoutFn(() => {
    stage.value += 1
    if (stage.value < last) stepping.start()
  }, () => steps[stage.value] ?? 0, { immediate: false })
  const held = (): void => {
    stepping.stop()
    stage.value = last
  }
  const again = (): void => {
    if (paused.value) return
    stage.value = 0
    stepping.start()
  }
  onMounted(() => {
    if (paused.value) return
    stage.value = 0
    watch(seen, now => { if (now) stepping.start() }, { immediate: true })
  })
  watch(paused, now => { if (now) held() })
  return { again, stage }
}

/**
 * Reveals the words a part leaves off once a reader holds it, one more of
 * them every `PAUSES.tile` from the first, which comes in at once, out of
 * `counts`, the number each part's words run to, and lets them go together
 * once the reader lets the part go or holds another.
 */
export function useRevealing(shown: Readonly<Ref<string>>, counts: ReadonlyMap<string, number>): Revealing {
  const key      = shallowRef<string | null>(null)
  const count    = shallowRef(0)
  const counting = useTimeoutFn(() => {
    count.value += 1
    if (count.value < (counts.get(key.value ?? '') ?? 0)) counting.start()
  }, PAUSES.tile, { immediate: false })
  watch(shown, now => {
    counting.stop()
    key.value   = counts.has(now) ? now : null
    count.value = key.value ? 1 : 0
    if (key.value) counting.start()
  })
  return { count, key }
}
