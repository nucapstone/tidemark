import { onTestFinished, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'

import { usePlayback } from '../../../../../docs/.vitepress/theme/components/talk/playback.ts'

/**
 * An audio element with a clock the test advances between media events.
 */
export async function player(hash = '') {
  history.replaceState(null, '', '/background/talk' + hash)
  const audio = document.createElement('audio')
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: 0, writable: true })
  const play = vi.spyOn(audio, 'play').mockResolvedValue()
  const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
  const scope = effectScope()
  onTestFinished(() => {
    scope.stop()
    history.replaceState(null, '', '/')
  })
  const element = shallowRef<HTMLAudioElement | undefined>(audio)
  const playback = scope.run(() => usePlayback(element))!
  await nextTick()
  return { audio, element, pause, play, playback }
}
