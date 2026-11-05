import { PAUSES, fmt }                     from '@tidemark/kit/drawing'
import { useDriven }                       from '@tidemark/kit/motion'
import { useResizeObserver, useTimeoutFn } from '@vueuse/core'
import { type ComputedRef, type Ref, computed, onMounted, shallowRef } from 'vue'

import { ticking } from '../../../../lib/shared/drawing/frames.ts'
import { RISE }    from '../../../../lib/shared/front/plate/schemas.ts'
import * as tide   from '../../../../lib/shared/front/plate/tide.ts'

/**
 * What the staff hands its rungs, meaning its ruling and each section's
 * graduation as the page has laid them out, its laying out again wherever what
 * it stands beside changes, the water's rise to a rung a keyboard reaches at
 * once, and a pointer's rest on a rung and its leaving, which raise the water
 * only after `RISE.dwell`, or after `PAUSES.aim` for a pointer heading for the
 * window beside the staff.
 */
interface Rising {
  graduations : ComputedRef<string[]>
  ladder      : ComputedRef<string>
  lay         : () => void
  leave       : () => void
  reach       : (index: number) => void
  rest        : (index: number, aiming?: boolean) => void
}

/**
 * How far past a whole number of lines a row may measure and still round down
 * to it, as a share of a line, since the browser rounds each line box it lays.
 */
const SLACK = 0.01

/**
 * The selector naming the part of the staff `name` marks, as the staff's
 * layout reads it.
 */
export const sounding = (name: string): string => `[data-sounding="${name}"]`

/**
 * Where `part` stands below the top of the staff, to a fraction of a pixel,
 * since an element's `offsetTop` rounds to a whole one.
 */
const below = (staff: HTMLElement, part: Element): number =>
  part.getBoundingClientRect().top - staff.getBoundingClientRect().top

/**
 * Rounds each section's row up to whole lines of its question, so one pitch
 * rules the whole staff and every section's top edge lands on it, and spreads
 * the rows evenly up to `least` where they run shorter.
 */
function lined(rows: readonly HTMLElement[], line: number, least: number): void {
  for (const row of rows) row.style.minHeight = ''
  const natural = rows.map(row => Math.ceil(row.getBoundingClientRect().height / line - SLACK))
  const lines   = tide.spread(natural, Math.ceil(least / line - SLACK))
  rows.forEach((row, index) => { row.style.minHeight = `${lines[index]! * line}px` })
}

/**
 * Where the page has laid the staff's parts out once every section's row
 * stands whole lines tall and the staff stands at least `least` tall, each
 * measured from the top of the staff itself.
 */
function laidOut(staff: HTMLElement, least: number): tide.Laid {
  const rows  = [...staff.querySelectorAll<HTMLElement>(sounding('row'))]
  const line  = Number(getComputedStyle(staff.querySelector(sounding('asks'))!).lineHeight.replace('px', ''))
  const datum = staff.querySelector(sounding('datum'))!
  lined(rows, line, least - datum.getBoundingClientRect().height)
  return {
    floor : below(staff, datum),
    line  : line,
    reach : staff.querySelector(sounding('number'))!.getBoundingClientRect().right
      - staff.getBoundingClientRect().left,
    tops  : rows.map(row => below(staff, row)),
    width : staff.clientWidth
  }
}

/**
 * Writes one moment of the water onto the layer it is drawn on, its fill, the
 * faint line, and its surface, in the order the layer holds them.
 */
function poured(water: SVGSVGElement, drawn: tide.Waterline, width: number): void {
  const [body, under, line] = water.children
  water.style.top           = `${fmt(drawn.top)}px`
  water.setAttribute('width', fmt(width))
  water.setAttribute('height', fmt(drawn.depth))
  body?.setAttribute('d', drawn.body)
  under?.setAttribute('d', drawn.under)
  line?.setAttribute('d', drawn.line)
}

/**
 * Calls `reach` for a rung only once a pointer has rested on it for
 * `RISE.dwell`, or for `PAUSES.aim` where it is heading for the window, and
 * never for one the pointer leaves sooner.
 */
function useResting(reach: (index: number) => void): Pick<Rising, 'leave' | 'rest'> {
  let rested    = 0
  let wait      = RISE.dwell * 1000
  const resting = useTimeoutFn(() => { reach(rested) }, () => wait, { immediate: false })
  return {
    leave : resting.stop,
    rest  : (index: number, aiming = false): void => {
      rested = index
      wait   = aiming ? PAUSES.aim : RISE.dwell * 1000
      resting.start()
    }
  }
}

/**
 * Holds the staff's ruling as the page last laid it out, standing at least as
 * tall as `least` reads, and lays it out again on `measure` only while the page
 * gives the staff a width, since the water's surface tilts across that width,
 * so a staff in a frame the page hides keeps its last layout and has none until
 * the page first shows it.
 */
function useLaid(
  staff : Ref<HTMLElement | undefined>,
  least : () => number
): { laid: Ref<tide.Laid | undefined>, measure: () => void } {
  const laid = shallowRef<tide.Laid>()
  return {
    laid    : laid,
    measure : () => { if (staff.value!.clientWidth > 0) laid.value = laidOut(staff.value!, least()) }
  }
}

/**
 * Raises the water behind the staff to the top edge of whichever section `at`
 * names, on the browser's clock for as long as the staff is on the screen, and
 * straight to it while that clock stands still, as it does while the site's
 * drawings hold or the staff is off the screen. The staff hands back its
 * ruling as the page has laid it out, standing at least as tall as `least`
 * reads each time it is laid out, and what a rung calls as a reader reaches for
 * it, at once from a keyboard and after a rest from a pointer. A staff the page
 * has not yet laid out draws nothing.
 *
 * Args:
 *   staff : The element the rungs and the datum stand in.
 *   water : The layer the water is drawn on.
 *   at    : Which section the water rises to.
 *   least : How tall the staff stands at least, read from the page as it lays
 *     the staff out.
 */
export function useRising(
  staff : Ref<HTMLElement | undefined>,
  water : Ref<SVGSVGElement | undefined>,
  at    : Ref<number>,
  least : () => number
): Rising {
  const { laid, measure } = useLaid(staff, least)
  let clock               = 0
  let level: tide.Level   = { a: 0, v: 0, y: 0 }

  const goal = (): number => laid.value!.tops[at.value]!
  const draw = (): void => {
    const { floor, width } = laid.value!
    poured(water.value!, tide.waterline(level, clock, width, floor), width)
  }
  const settle = (): void => {
    if (!laid.value) return
    level = { a: 0, v: 0, y: goal() }
    draw()
  }
  const clocked = ticking(seconds => {
    if (!laid.value) return
    clock += seconds
    level  = tide.risen(level, goal(), seconds)
    draw()
  })

  const lay = (): void => {
    measure()
    if (!clocked.active.value) settle()
  }

  useDriven(() => clocked, staff)
  useResizeObserver(staff, lay)
  onMounted(() => {
    measure()
    settle()
  })
  const reach = (index: number): void => {
    at.value = index
    if (!clocked.active.value) settle()
  }
  return {
    graduations : computed(() => laid.value ? tide.graduations(laid.value) : []),
    ladder      : computed(() => laid.value ? tide.ruling(laid.value) : ''),
    lay         : lay,
    reach       : reach,
    ...useResting(reach)
  }
}
