import { useEventListener } from '@vueuse/core'
import { type Ref, onScopeDispose, shallowRef, watch } from 'vue'

/** The second the recording starts from, past the digital silence opening the master. */
export const FIRST_SOUND = 0.55

/**
 * The second the page stands at in `player`, which is the start while the player
 * rests on the first sound ahead of a press.
 */
export function standingAt(player: HTMLAudioElement | undefined): number {
  const at = player?.currentTime ?? 0
  return player?.paused && Math.abs(at - FIRST_SOUND) < 0.01 ? 0 : at
}

/** Has the player buffer the recording ahead of a press once the page itself has loaded. */
function bufferOnceLoaded(audio: Ref<HTMLAudioElement | undefined>): void {
  const buffer = (): void => {
    if (audio.value && document.readyState === 'complete') audio.value.preload = 'auto'
  }
  useEventListener('load', buffer, { once: true })
  watch(audio, buffer, { flush: 'post', immediate: true })
}

/**
 * Whether a press or a stall has left the recording asked for and not yet
 * sounding.
 */
function followWaiting(audio: Ref<HTMLAudioElement | undefined>) {
  const waiting = shallowRef(false)
  useEventListener(audio, ['playing', 'pause', 'ended'], event => {
    if (event.type === 'playing' || audio.value!.paused) waiting.value = false
  })
  useEventListener(audio, 'waiting', () => {
    waiting.value = !audio.value!.paused
  })
  return waiting
}

/** A failed media source and a rejected play request both release the transport. */
function audioStart(audio: Ref<HTMLAudioElement | undefined>, stopped: () => void) {
  const waiting = followWaiting(audio)
  const error = shallowRef('')
  const failed = (): void => {
    audio.value?.pause()
    stopped()
    waiting.value = false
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
    // A player already sounding fires no further `playing` event.
    if (player.paused) waiting.value = true
    void player.play().catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (audio.value === player) failed()
    })
  }
  return { error, startPlayback, waiting }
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
  const { error, startPlayback, waiting } = audioStart(audio, () => {
    playing.value = false
    stopFrame()
  })
  const readTime = (): void => {
    currentTime.value = standingAt(audio.value)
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
  bufferOnceLoaded(audio)
  onScopeDispose(stopFrame)
  return { currentTime, error, muted, playing, readTime, startPlayback, waiting }
}
