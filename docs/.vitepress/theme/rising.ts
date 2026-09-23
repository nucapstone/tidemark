import { usePreferredReducedMotion, useRafFn, useResizeObserver }      from '@vueuse/core'
import { type ComputedRef, type Ref, computed, onMounted, shallowRef } from 'vue'

import * as recorder from '../lib/shared/recorder.ts'
import { TIMING }    from '../lib/shared/strip-schemas.ts'
import { fmt }       from '../lib/shared/svg.ts'
import { useDriven } from './motion.ts'

/**
 * Where the page has laid the staff's parts out, each measured from the top of
 * the staff itself.
 */
function laidOut(staff: HTMLElement): recorder.Laid {
  const rows  = [...staff.querySelectorAll<HTMLElement>('.tm-reading-row')]
  const named = rows.map(row => row.querySelector<HTMLElement>('.tm-caps')!)
  return {
    floor  : staff.querySelector<HTMLElement>('.tm-reading-datum')!.offsetTop,
    indent : named[0]!.offsetLeft,
    names  : named.map((name, index) => rows[index]!.offsetTop + name.offsetTop + name.offsetHeight / 2),
    tops   : rows.map(row => row.offsetTop),
    width  : staff.clientWidth
  }
}

/**
 * Writes one moment of the water onto the layer it is drawn on, its fill, the
 * faint line, and its surface, in the order the layer holds them.
 */
function poured(water: SVGSVGElement, drawn: recorder.Waterline, width: number): void {
  const [body, under, line] = water.children
  water.style.top           = `${fmt(drawn.top)}px`
  water.setAttribute('width', fmt(width))
  water.setAttribute('height', fmt(drawn.depth))
  body?.setAttribute('d', drawn.body)
  under?.setAttribute('d', drawn.under)
  line?.setAttribute('d', drawn.line)
}

/**
 * Raises the water behind the staff to whichever rung `at` names, on the
 * browser's clock for as long as the staff is on the screen, and straight to
 * the rung for a reader who prefers reduced motion. It hands back the staff's
 * ruling as the page has laid it out, and what a rung calls as a reader
 * reaches for it.
 *
 * Args:
 *   staff : The element the rungs and the datum stand in.
 *   water : The layer the water is drawn on.
 *   at    : Which rung the water rises to.
 */
export function useRising(
  staff : Ref<HTMLElement | undefined>,
  water : Ref<SVGSVGElement | undefined>,
  at    : Ref<number>
): { ladder: ComputedRef<string>, reach: (index: number) => void } {
  const laid                = shallowRef<recorder.Laid>()
  const motion              = usePreferredReducedMotion()
  let clock                 = 0
  let level: recorder.Level = { a: 0, v: 0, y: 0 }

  const draw = (): void => {
    const { floor, width } = laid.value!
    poured(water.value!, recorder.waterline(level, clock, width, floor), width)
  }
  const settle = (): void => {
    level = { a: 0, v: 0, y: laid.value!.tops[at.value]! }
    draw()
  }
  const measure = (): void => { laid.value = laidOut(staff.value!) }
  const frame   = useRafFn(({ delta }) => {
    const seconds = Math.min(TIMING.stall, delta / 1000)
    clock        += seconds
    level         = recorder.risen(level, laid.value!.tops[at.value]!, seconds)
    draw()
  }, { immediate: false })

  useDriven(() => ({ start: frame.resume, stop: frame.pause }), staff)
  useResizeObserver(staff, () => {
    measure()
    if (!frame.isActive.value) settle()
  })
  onMounted(() => {
    measure()
    settle()
  })

  return {
    ladder : computed(() => laid.value ? recorder.readingStaff(laid.value) : ''),
    reach  : (index: number): void => {
      at.value = index
      if (motion.value === 'reduce') settle()
    }
  }
}
