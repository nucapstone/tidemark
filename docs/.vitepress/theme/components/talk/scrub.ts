import { type Ref, ref } from 'vue'

import type { Stop } from '../../../lib/shared/talk/recording.ts'
import { DURATION }  from './stops.ts'

const DRAG_THRESHOLD = 4

interface ScrubOptions {
  axis          : 'x' | 'y'
  blockSelector : string
  onGo          : (stop: Stop) => void
  onPause       : () => void
  onPreviewSeek : (seconds: number) => void
  onSeek        : (seconds: number) => void
  scrubbing     : Ref<boolean>
  time          : () => number
}

function pointerTime(field: HTMLElement | null, axis: 'x' | 'y', coord: number, fallback: number): number {
  const box    = field?.getBoundingClientRect()
  const len    = axis === 'x' ? box?.width : box?.height
  const origin = axis === 'x' ? box?.left : box?.top
  if (!box || !len || len <= 0 || origin === undefined) return fallback
  return Math.max(0, Math.min(1, (coord - origin) / len)) * DURATION
}

/**
 * Shared pointer-scrubbing and hover-preview state for both the horizontal
 * tape and vertical rail, distinguishing a clean click on a chapter block from
 * a pointer drag.
 */
export function useScrub(options: ScrubOptions) {
  const fieldRef  = ref<HTMLElement | null>(null)
  const hoverTime = ref<number | null>(null)
  let downCoord   = 0
  let dragged     = false
  let onBlock     = false
  const coordOf   = (event: PointerEvent): number => options.axis === 'x' ? event.clientX : event.clientY
  const timeOf    = (coord: number): number => pointerTime(fieldRef.value, options.axis, coord, options.time())
  const capture   = (id: number): void => { fieldRef.value?.setPointerCapture?.(id) }

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    downCoord = coordOf(event)
    dragged   = false
    onBlock   = Boolean((event.target as Element | null)?.closest(options.blockSelector))
    options.onPause()
    options.scrubbing.value = true
    const seconds = timeOf(downCoord)
    hoverTime.value = seconds
    if (!onBlock) { capture(event.pointerId); options.onPreviewSeek(seconds) }
  }
  const onPointerMove = (event: PointerEvent): void => {
    const coord   = coordOf(event)
    const seconds = timeOf(coord)
    hoverTime.value = seconds
    if (!options.scrubbing.value) return
    if (!dragged && Math.abs(coord - downCoord) >= DRAG_THRESHOLD) { dragged = true; capture(event.pointerId) }
    if (dragged || !onBlock) options.onPreviewSeek(seconds)
  }
  const onPointerUp = (event: PointerEvent): void => {
    if (!options.scrubbing.value) return
    options.scrubbing.value = false
    if (fieldRef.value?.hasPointerCapture?.(event.pointerId)) fieldRef.value.releasePointerCapture(event.pointerId)
    if (dragged || !onBlock) options.onSeek(timeOf(coordOf(event)))
  }
  const onPointerLeave = (): void => { if (!options.scrubbing.value) hoverTime.value = null }
  const pressBlock     = (slide: number): void => { if (dragged) { dragged = false; return } options.onGo({ beat: 0, slide }) }
  return { fieldRef, hoverTime, onPointerDown, onPointerLeave, onPointerMove, onPointerUp, pressBlock }
}
