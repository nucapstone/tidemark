import { Reach, reaching, touching } from '@tidemark/kit/chrome'
import * as svg                      from '@tidemark/kit/drawing'
import { useMotion }                 from '@tidemark/kit/motion'
import { usePreferredReducedMotion } from '@vueuse/core'
import { type Ref, type ShallowRef, computed, onMounted, onUnmounted, onUpdated, ref, shallowRef, useId, watch } from 'vue'

import * as ridges from '../../../lib/shared/findings/ridges.ts'
import { useColumn } from '../../shared/drawn.tsx'
import { FRONT_HERTZ, LAYOUTS, MOVE, TABLET_FROM, type Frame } from './ridgeset.ts'
import { type Springs, useSprung } from './springs.ts'

type Ridge = ridges.Ridge
type Box   = Ref<HTMLElement | undefined>

/**
 * What the figure keeps of the gauge a reader reaches: the reach itself, the
 * gauge the focus ring rests on, whether the key is open, the height of the
 * page's bar the figure's own bar sits under, and the properties that make
 * one row reachable.
 */
export interface Reached {
  readonly navTop    : Ref<number>
  readonly opened    : Ref<boolean>
  readonly reach     : Reach<Ridge | null>
  readonly reachable : (gauge: Ridge) => Record<string, unknown>
  readonly ringed    : ShallowRef<Ridge | null>
}

/**
 * Scrolls a row tabbed to out from under the bar that stays at the top.
 */
const clearOfBar = (box: Box, row: Element): void => {
  const bar = box.value?.querySelector('[data-header]')?.getBoundingClientRect()
  const at  = row.getBoundingClientRect()
  if (bar && at.top < bar.bottom) scrollBy(0, at.top - bar.bottom - 8)
}

/**
 * What a row takes to be a button that is picked by a press and reached by a
 * pointer or the focus.
 */
const marksOf = (box: Box, reach: Reach<Ridge | null>, ringed: ShallowRef<Ridge | null>, gauge: Ridge): Record<string, unknown> => {
  const toggle = (): void => { reach.picked.value = reach.picked.value === gauge ? null : gauge }
  return {
    'aria-label'     : ridges.said(gauge),
    'aria-pressed'   : reach.picked.value === gauge,
    'data-gauge'     : gauge.station,
    'onBlur'         : () => {
      if (ringed.value !== gauge) return
      ringed.value = null
      reach.release()
    },
    'onClick'        : toggle,
    'onFocus'        : (event: FocusEvent) => {
      const row = event.currentTarget as Element
      if (!row.matches(':focus-visible')) return
      ringed.value = gauge
      reach.hold(gauge)
      clearOfBar(box, row)
    },
    'onKeydown'      : (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      toggle()
    },
    'onPointerenter' : (event: PointerEvent) => { if (!touching(event)) reach.hold(gauge) },
    'onPointerleave' : (event: PointerEvent) => { if (!touching(event)) reach.release() },
    'role'           : 'button',
    'tabindex'       : 0
  }
}

/**
 * Keeps the gauge reached, with the Escape key and a press outside every row
 * and the bar clearing the pick.
 */
export function useReached(box: Box): Reached {
  const reach  = new Reach<Ridge | null>(shallowRef(null))
  const ringed = shallowRef<Ridge | null>(null)
  const navTop = ref(0)
  const opened = ref(false)

  const clear   = (): void => {
    reach.pointing.value = null
    reach.picked.value   = null
  }
  const keyed   = (event: KeyboardEvent): void => { if (event.key === 'Escape') clear() }
  const outside = (event: PointerEvent): void => {
    if (reach.picked.value && !reaching(event.target, 'gauge') && !reaching(event.target, 'header')) clear()
  }

  onMounted(() => {
    navTop.value = document.querySelector('.VPNav')?.clientHeight ?? 0
    document.addEventListener('keydown', keyed)
    document.addEventListener('pointerdown', outside)
  })
  onUnmounted(() => {
    document.removeEventListener('keydown', keyed)
    document.removeEventListener('pointerdown', outside)
  })

  return { navTop, opened, reach, reachable: gauge => marksOf(box, reach, ringed, gauge), ringed }
}

/**
 * Sets each ridge's parts to where the springs hold them: the shade's height,
 * and each other part's lift, height, and opacity.
 */
const paintParts = (box: Box, springs: Springs): void => {
  box.value?.querySelectorAll<SVGGElement>('[data-part]').forEach(part => {
    const { base = '0', part: kind, station = '' } = part.dataset
    const front  = svg.clamp(springs.at(`front-${station}`))
    const raised = springs.at(`raise-${station}`)
    if (kind === 'shade') {
      part.setAttribute('transform', `translate(0 ${base}) scale(1 ${Math.max(0, raised / 9).toFixed(4)}) translate(0 -${base})`)
    } else {
      part.setAttribute('transform', `translate(0 ${(Number(base) - raised).toFixed(2)}) scale(1 ${Math.max(0.02, springs.at(`tall-${station}`, 1)).toFixed(4)}) translate(0 -${base})`)
    }
    if (kind === 'back') return
    part.style.opacity    = (kind === 'shade' ? 0.26 * front : front).toFixed(3)
    part.style.visibility = front < 0.004 ? 'hidden' : 'visible'
  })
}

/**
 * Aims every ridge's springs at the gauge reached, or at rest where none is.
 */
const aimAll = (reach: Reach<Ridge | null>, phone: boolean, springs: Springs): void => {
  const on = reach.shown.value
  for (const gauge of ridges.RIDGES) {
    const away = on ? ridges.awayOf(gauge, on) : 0
    const mine = on === gauge
    const pace = MOVE.hertz / (1 + MOVE.lag * Math.min(away, 8))
    springs.aim(`tall-${gauge.station}`, on ? MOVE.tall(away, phone) : 1, pace, on && !mine ? 1 : MOVE.damping)
    springs.aim(`raise-${gauge.station}`, mine ? MOVE.raise(phone) : 0, pace, mine ? MOVE.damping : 1)
    springs.aim(`front-${gauge.station}`, mine ? 1 : 0, FRONT_HERTZ)
  }
}

/**
 * Carries the ridges to the gauge reached on springs, landing them at once
 * where the layout changes or `still` holds.
 */
export function useMoves(box: Box, reach: Reach<Ridge | null>, phone: Readonly<Ref<boolean>>, still: Readonly<Ref<boolean>>): void {
  const { go, springs } = useSprung(() => still.value, next => { paintParts(box, next) })
  const settle = (): void => {
    aimAll(reach, phone.value, springs)
    springs.land()
    paintParts(box, springs)
  }

  watch([reach.shown, still], () => {
    aimAll(reach, phone.value, springs)
    go()
  }, { flush: 'post' })
  watch(phone, settle, { flush: 'post' })
  onUpdated(() => { paintParts(box, springs) })
  onMounted(settle)
}

/**
 * Keeps the figure's state and moves its ridges, and returns the column's
 * element with a function reading the frame the figure draws at this moment.
 */
export const useFrame = (): { box: Ref<HTMLElement | undefined>, frame: () => Frame } => {
  const { across, box } = useColumn()
  const { paused }      = useMotion()
  const preferred       = usePreferredReducedMotion()
  const still           = computed(() => paused.value || preferred.value === 'reduce')
  const phone           = computed(() => across.value - 30 < TABLET_FROM)
  const id              = useId()
  const { navTop, opened, reach, reachable, ringed } = useReached(box)
  /** The gauge the bar last named, kept while its figures fade. */
  let lasting: ridges.Ridge | null = null
  useMoves(box, reach, phone, still)

  const frame = (): Frame => {
    const on = reach.shown.value
    if (on) lasting = on
    return {
      fade      : what => still.value ? 'none' : `${what} 220ms ${svg.EASED}`,
      id,
      is        : phone.value,
      laid      : LAYOUTS[phone.value ? 'phone' : 'tablet'],
      on,
      opened    : opened.value,
      reachable,
      ringed    : ringed.value,
      still     : still.value,
      told      : on ?? lasting,
      top       : navTop.value,
      toggleKey : () => { opened.value = !opened.value },
      wide      : Math.max(270, across.value - 30)
    }
  }
  return { box, frame }
}
