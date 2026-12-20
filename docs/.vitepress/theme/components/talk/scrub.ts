import { type Ref, ref } from 'vue'

import type { Playback } from './playback.ts'
import { DURATION } from './stops.ts'

const DRAG_THRESHOLD = 4

interface Gesture {
  block: Element | null
  box: DOMRect
  down: PointerEvent
  last: number | undefined
}

type Axis = 'x' | 'y'

function pointerTime(box: DOMRect, axis: Axis, event: PointerEvent): number {
  const fraction = axis === 'x' ? (event.clientX - box.left) / box.width : (event.clientY - box.top) / box.height
  return Math.max(0, Math.min(1, fraction)) * DURATION
}

function update(drag: Gesture | undefined, axis: Axis, event: PointerEvent, playback: Playback): number {
  const box = drag?.box ?? (event.currentTarget as HTMLElement).getBoundingClientRect()
  const time = pointerTime(box, axis, event)
  if (drag) {
    const { block, down, last } = drag
    if (last === undefined) {
      if (block && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < DRAG_THRESHOLD) return time
      playback.pause()
    }
    drag.last = time
    playback.previewSeek(time)
  }
  return time
}

function capture(event: PointerEvent): Gesture | undefined {
  const field = event.currentTarget as HTMLElement
  const box = field.getBoundingClientRect()
  if (!box.width || !box.height) return undefined
  const block = (event.target as Element).closest('button')
  const owner = block ?? field
  owner.setPointerCapture?.(event.pointerId)
  return { block, box, down: event, last: undefined }
}

function chapterPress(playback: Playback) {
  let consumed: Element | null = null
  function pressBlock(event: MouseEvent, slide: number): void {
    // A drag may produce no click at all. A fresh press clears the guard,
    // and keyboard and assistive activations always have zero click detail.
    if (event.detail && event.currentTarget === consumed) {
      consumed = null
      return
    }
    playback.playSlide(slide)
  }
  return {
    pressBlock,
    consume(block: Element | null): void {
      consumed = block
    }
  }
}

/**
 * Capture on the pressed button so a tap still activates it. Keep the field's
 * initial bounds throughout the gesture, even as the caption reflows below it.
 */
export function useScrub(axis: Axis, playback: Playback, scrubbing: Ref<boolean>) {
  const hoverTime = ref<number | null>(null)
  let gesture: Gesture | undefined
  const chapters = chapterPress(playback)

  function onPointerdown(event: PointerEvent): void {
    if (event.button !== 0 || scrubbing.value) return
    gesture = capture(event)
    if (!gesture) return
    chapters.consume(null)
    scrubbing.value = true
    hoverTime.value = update(gesture, axis, event, playback)
  }

  function onPointermove(event: PointerEvent): void {
    if (gesture && gesture.down.pointerId !== event.pointerId) return
    if (!gesture && scrubbing.value) return
    hoverTime.value = update(gesture, axis, event, playback)
  }

  function finish(event: PointerEvent): void {
    if (!gesture || event.pointerId !== gesture.down.pointerId) return
    const { block, box, last } = gesture
    gesture = undefined
    scrubbing.value = false
    hoverTime.value = null
    // Cancellation and lost capture can carry meaningless coordinates.
    if (last !== undefined) {
      chapters.consume(block)
      playback.seek(event.type === 'pointerup' ? pointerTime(box, axis, event) : last)
    }
  }

  const listeners = {
    onLostpointercapture: finish,
    onPointercancel: finish,
    onPointerdown,
    onPointermove,
    onPointerup: finish,
    onPointerleave: () => {
      if (!gesture) hoverTime.value = null
    }
  }
  return { hoverTime, listeners, pressBlock: chapters.pressBlock }
}
