import { mount } from '@vue/test-utils'
import { vi } from 'vitest'
import { nextTick } from 'vue'

import { useStage } from '../../../../../docs/.vitepress/theme/components/talk/stage.ts'
import { RecordedTalk } from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))
vi.mock('../../../../../docs/.vitepress/theme/components/talk/stage.ts', () => ({ useStage: vi.fn<typeof useStage>() }))

export const staged = vi.mocked(useStage)

/** Let a control handle the key before the talk's document shortcuts see it. */
export async function pressed(target: EventTarget, key: string, options: KeyboardEventInit = {}): Promise<boolean> {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...options })
  target.dispatchEvent(event)
  await nextTick()
  return event.defaultPrevented
}

export async function drive(audio: HTMLAudioElement, seconds?: number, playing?: boolean): Promise<void> {
  if (seconds !== undefined) {
    audio.currentTime = seconds
    audio.dispatchEvent(new Event('timeupdate'))
  }
  if (playing !== undefined) {
    Object.defineProperty(audio, 'paused', { configurable: true, value: !playing, writable: true })
    audio.dispatchEvent(new Event(playing ? 'play' : 'pause'))
  }
  await nextTick()
}

export async function mounted(seconds = 0, playing = false) {
  const talk = mount(RecordedTalk, { attachTo: document.body })
  const audio = talk.get('audio').element
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: seconds, writable: true })
  await nextTick()
  if (seconds || playing) await drive(audio, seconds || undefined, playing || undefined)
  return talk
}
