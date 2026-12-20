// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick }             from 'vue'

import { RECORDING }    from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { localTime }    from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { RecordedTalk } from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'
import { test }         from '../../../common/harness/mounting.ts'

const staged = vi.hoisted(() => vi.fn<(...shown: unknown[]) => void>())

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))
vi.mock('../../../../../docs/.vitepress/theme/components/talk/stage.ts', () => ({ useStage: staged }))

/** Drives the talk's audio element to `seconds` or flips its playing state. */
async function drive(audio: HTMLAudioElement, seconds?: number, playing?: boolean): Promise<void> {
  if (seconds !== undefined) { audio.currentTime = seconds; audio.dispatchEvent(new Event('timeupdate')) }
  if (playing !== undefined) {
    Object.defineProperty(audio, 'paused', { configurable: true, value: !playing, writable: true })
    audio.dispatchEvent(new Event(playing ? 'play' : 'pause'))
  }
  await nextTick()
}

/** Mounts the talk with the recording standing at `seconds`, playing or paused. */
async function mounted(seconds = 0, playing = false) {
  const talk  = mount(RecordedTalk, { attachTo: document.body })
  const audio = talk.get('audio').element
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: seconds, writable: true })
  await nextTick()
  if (seconds || playing) await drive(audio, seconds || undefined, playing || undefined)
  return talk
}

describe('the recorded talk', () => {
  test('serves the recording and both its tracks from the site, captions on by default', async () => {
    const talk  = await mounted()
    const audio = talk.get('audio')
    expect(audio.get('source').attributes()).toMatchObject({
      src  : `/under/recording/${RECORDING.file}`,
      type : 'audio/webm'
    })
    expect(audio.get('track[kind="captions"]').attributes()).toHaveProperty('default')
    const tracks = audio.findAll('track').map(track => [track.attributes('kind'), track.attributes('src')])
    expect(tracks).toStrictEqual([
      ['captions', '/under/recording/captions.vtt'],
      ['chapters', '/under/recording/chapters.vtt']
    ])
  })

  test('renders 13 proportional slide blocks in both vertical rail and horizontal tape', async () => {
    const talk   = await mounted(RECORDING.slides[2]![1])
    const vrails = talk.findAll('button.tm-talk-vblock')
    const tapes  = talk.findAll('button.tm-talk-tblock')
    expect(vrails).toHaveLength(13)
    expect(tapes).toHaveLength(13)
    expect(vrails.map(btn => btn.attributes('aria-current') === 'true').indexOf(true)).toBe(2)
    expect(tapes.map(btn => btn.attributes('aria-current') === 'true').indexOf(true)).toBe(2)
  })

  const chapters = RECORDING.slides.map(([at], index) => ({ at, index }))
  test.each(chapters)('jumps to slide $index at $at from the vertical rail and sets the address', async ({ at, index }) => {
    const talk  = await mounted()
    const audio = talk.get('audio').element
    const block = talk.findAll('button.tm-talk-vblock')[index]!
    await block.trigger('click')
    expect(audio.currentTime).toBe(at)
    expect(block.attributes('aria-current')).toBe('true')
    expect(window.location.hash).toBe(`#t=${at}`)
  })
})

describe('sharing a moment', () => {
  test('copies the native playhead under the page base, confirming only after the write', async () => {
    history.replaceState(null, '', '/under/background/talk?from=site#t=1')
    const pending = Promise.withResolvers<void>()
    const write   = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValue(pending.promise)
    const talk    = await mounted()
    Object.defineProperty(talk.get('audio').element, 'currentTime', { configurable: true, get: () => 79.4567, set: () => {} })
    await talk.get('button[aria-label="Copy link"]').trigger('click')
    expect(write).toHaveBeenCalledWith(`${location.origin}/under/background/talk?from=site#t=79.457`)
    expect(talk.text()).not.toContain('Copied')
    pending.resolve()
    await flushPromises()
    expect(talk.text()).toContain('Copied #t=79.457')
  })

  test('offers a stable link for manual copying if the clipboard refuses the write', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    const talk  = await mounted()
    const audio = talk.get('audio').element
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 9 })
    await talk.get('button[aria-label="Copy link"]').trigger('click')
    await flushPromises()
    const field = talk.get<HTMLInputElement>('input[aria-label="Link to this moment"]')
    expect([field.element.value, field.element.readOnly]).toStrictEqual([new URL('#t=9', location.href).href, true])
    expect(talk.text()).not.toContain('Copied')
  })
})

describe('shared address and stage', () => {
  test('opens at the moment a shared address carries and hands the stop to the stage', async () => {
    window.history.replaceState(null, '', '/background/talk#t=12.5')
    const talk  = await mounted()
    const audio = talk.find('audio').element
    let held    = 0
    Object.defineProperty(audio, 'currentTime', {
      configurable : true,
      get          : () => held,
      set          : (seconds: number) => { held = seconds }
    })
    audio.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    expect(held).toBe(12.5)

    await mounted(RECORDING.slides[4]![2])
    const stop = staged.mock.calls.at(-1)![1] as () => unknown
    expect(stop()).toStrictEqual({ beat: 2, slide: 4 })
  })
})

describe('the clocks of the edited talk', () => {
  test('fits the slide 12 drawing between the recorded words of the master', () => {
    const first = { beat: 0, slide: 11 }
    const last  = { beat: 3, slide: 11 }
    expect(localTime(first, 491.31)).toBe(0)
    expect(localTime(first, 493.52)).toBe(0)
    expect(localTime(first, 501.95)).toBeCloseTo(8.6)
    expect(localTime(last, 553.85)).toBeCloseTo(64.04)
    expect(localTime(last, 559.02)).toBeCloseTo(69.34)
    expect(localTime(last)).toBeCloseTo(69.34)
  })

  test('lets the last frame of the closing slide settle after the last word', () => {
    const closing = { beat: 2, slide: 12 }
    expect(localTime(closing, 591.35)).toBeCloseTo(30.12)
    expect(localTime(closing, 598)).toBeCloseTo(30.58)
  })
})

describe('the pages naming the talk', () => {
  const pages = import.meta.glob<string>('../../../../../docs/pages/{index,background/index,background/talk}.md', { eager: true, import: 'default', query: '?raw' })
  test('reads every page that links the talk', () => {
    expect(Object.keys(pages)).toHaveLength(3)
  })
  test.each(Object.entries(pages))('%s names the release the recording comes from', (_, text) => {
    expect(text.match(/\d+\.\d+\.\d+/gu)).toContain(RECORDING.release)
    expect(text).toContain(`as of \`${RECORDING.release}\``)
  })
})
