import { useMotion }                from '@tidemark/kit/motion'
import { useIntervalFn }            from '@vueuse/core'
import { type Ref, onMounted, ref } from 'vue'

/**
 * Counts from zero up to `count` once the component mounts, one step every
 * `every` milliseconds, or stands at `count` from the mount while the site's
 * drawings hold.
 */
export function useCount(count: number, every: number): Readonly<Ref<number>> {
  const at                = ref(0)
  const { paused }        = useMotion()
  const { pause, resume } = useIntervalFn(() => {
    at.value += 1
    if (at.value >= count) pause()
  }, every, { immediate: false })
  onMounted(() => {
    if (paused.value) at.value = count
    else resume()
  })
  return at
}
