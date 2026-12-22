import { useEventListener } from '@vueuse/core'
import { type Ref, onScopeDispose, shallowRef, watch } from 'vue'

import { primeVoice } from './recorded-voice.ts'

/** A failed media source and a rejected play request both release the transport. */
function audioStart(audio: Ref<HTMLAudioElement | undefined>, stopped: () => void) {
  const error = shallowRef('')
  const failed = (): void => {
    audio.value?.pause()
    stopped()
    error.value = 'The recording could not play. Press Play to try again.'
  }
  // A failed <source> can leave play() pending indefinitely without an audio error.
  useEventListener(
    audio,
    'error',
    event => {
      if (event.target === audio.value || event.target instanceof HTMLSourceElement) failed()
    },
    { capture: true }
  )
  const startPlayback = (): void => {
    const player = audio.value
    if (!player) return
    if (player.error || player.networkState === player.NETWORK_NO_SOURCE) {
      const at = player.currentTime
      player.load()
      player.currentTime = at
    }
    error.value = ''
    primeVoice(player)
    void player.play().catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (audio.value === player) failed()
    })
  }
  return { error, startPlayback }
}

/**
 * Tracks the element's playhead, mute state, and playing state from its own
 * properties on each native event, with a frame loop while playing so timeline
 * playheads glide smoothly between `timeupdate` ticks.
 */
export function followAudio(audio: Ref<HTMLAudioElement | undefined>) {
  const currentTime = shallowRef(0)
  const playing = shallowRef(false)
  const muted = shallowRef(false)
  let frame = 0
  const stopFrame = (): void => {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }
  const { error, startPlayback } = audioStart(audio, () => {
    playing.value = false
    stopFrame()
  })
  const readTime = (): void => {
    currentTime.value = audio.value!.currentTime
  }
  const tick = (): void => {
    if (!playing.value || !audio.value) {
      frame = 0
      return
    }
    readTime()
    frame = requestAnimationFrame(tick)
  }
  const syncMute = (): void => {
    muted.value = Boolean(audio.value?.muted)
  }
  useEventListener(audio, 'timeupdate', readTime, { passive: true })
  useEventListener(audio, 'volumechange', syncMute)
  useEventListener(audio, ['play', 'playing', 'pause', 'ended'], () => {
    const active = !error.value && !audio.value!.paused && !audio.value!.ended
    playing.value = active
    if (active && !frame && typeof requestAnimationFrame === 'function') {
      frame = requestAnimationFrame(tick)
    } else if (!active) {
      stopFrame()
    }
  })
  watch(audio, syncMute, { flush: 'post' })
  onScopeDispose(stopFrame)
  return { currentTime, error, muted, playing, readTime, startPlayback }
}
