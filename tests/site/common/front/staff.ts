import { type VueWrapper, mount } from '@vue/test-utils'
import { vi }                     from 'vitest'

import { FirstSoundings } from '../../../../docs/.vitepress/theme/components/front/first-soundings/first-soundings.tsx'
import { sounding }       from '../../../../docs/.vitepress/theme/components/front/first-soundings/rising.ts'
import { touching }       from '../harness/mounting.ts'

/**
 * Where the page lays the staff's datum, the row each section stands on a
 * hundred above the one below it, so the first row sits lowest, how tall a line
 * of a section's question stands, so each row spans five of them, and how wide
 * the staff runs.
 */
export const FLOOR = 400
const LINE        = 20
export const WIDE  = 240
/**
 * How tall each row measures before the staff rounds it up to whole lines of
 * its question, where the second runs a hundredth of a line past five, which
 * the browser's rounding of its line boxes can add.
 */
const MEASURED = [91, 100.1, 101, 100]

/**
 * Where the row of the section at `index` stands its top edge.
 */
export const rowTop = (index: number): number => FLOOR - 100 * (index + 1)

/**
 * Lays the staff's parts out `drop` further down the page, the staff `WIDE`
 * across, each number's figures ending 62 across it, and the window's frame
 * `framed` tall of itself and a thousand taller where it stretches, since
 * happy-dom lays out nothing.
 */
export function laying(drop = 0, framed = 0): void {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function wide(this: HTMLElement) {
    return this.dataset.sounding === 'staff' ? WIDE : 0
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function laid(
    this: HTMLElement
  ) {
    const index = [...this.parentElement?.children ?? []].indexOf(this)
    const part  = this.dataset.sounding
    if (part === 'datum') return new DOMRect(0, FLOOR + drop, 0, 0)
    if (part === 'number') return new DOMRect(26, 0, 36, 0)
    if (part === 'browser') return new DOMRect(0, 0, 0, framed + (this.style.flexGrow === '0' ? 0 : 1000))
    if (part !== 'row') return new DOMRect()
    return new DOMRect(0, rowTop(index) + drop, 0, MEASURED[index])
  })
}

/**
 * Runs the frames the staff has asked for, `frames` of them at sixty a second
 * from frame `from` onward.
 */
export function running(tick: (now: number) => void, from: number, frames: number): void {
  for (let frame = from; frame < from + frames; frame += 1) tick(frame * 1000 / 60)
}

/**
 * First Soundings mounted on a page that lays the staff out, its questions a
 * line `LINE` tall, with each frame it requests held back until `tick` runs it
 * at a moment the test names, on a device that hovers unless `touches`, or on
 * a page that lays out nothing unless `laid`, as a frame the page hides
 * measures nothing.
 */
export function staffed(
  { laid = true, touches = false }: { laid?: boolean, touches?: boolean } = {}
): { staff: VueWrapper, tick: (now: number) => void, top: () => number } {
  let id        = 0
  const pending = new Map<number, FrameRequestCallback>()
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => {
    id += 1
    pending.set(id, run)
    return id
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(handle => { pending.delete(handle) })
  touching(touches)
  document.head.insertAdjacentHTML('beforeend', `<style>${sounding('asks')} { line-height: ${LINE}px }</style>`)
  if (laid) laying()
  const staff = mount(FirstSoundings, { attachTo: document.body })
  return {
    staff : staff,
    tick  : now => {
      const queued = [...pending.values()]
      pending.clear()
      for (const run of queued) run(now)
    },
    top   : () => Number(staff.get<SVGSVGElement>(sounding('water')).element.style.top.replace('px', ''))
  }
}

/**
 * The section whose name the lit row carries.
 */
export const lit = (staff: VueWrapper): string[] =>
  staff.findAll(`${sounding('row')}[data-on] .caps`).map(on => on.text())

/**
 * How tall the staff has set each section's row.
 */
export const rowHeights = (staff: VueWrapper): string[] =>
  staff.findAll<HTMLElement>(sounding('row')).map(row => row.element.style.minHeight)
