// @vitest-environment happy-dom
import { mount }                          from '@vue/test-utils'
import { describe, expect, vi }           from 'vitest'
import { type Ref, nextTick, shallowRef } from 'vue'

import { RECORDING }    from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { RecordedTalk } from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'
import { test }         from '../../../common/harness/mounting.ts'

const media  = vi.hoisted(() => ({ currentTime: undefined as unknown as Ref<number>, playing: undefined as unknown as Ref<boolean> }))
const staged = vi.hoisted(() => vi.fn<(...shown: unknown[]) => void>())

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))
vi.mock('@vueuse/core', async importOriginal => ({
  ...await importOriginal<typeof import('@vueuse/core')>(),
  useMediaControls: () => media
}))
vi.mock('../../../../../docs/.vitepress/theme/components/talk/stage.ts', () => ({ useStage: staged }))

/**
 * Mounts the talk with the recording standing at `seconds`, playing or paused.
 */
function mounted(seconds = 0, playing = false) {
  media.currentTime = shallowRef(seconds)
  media.playing     = shallowRef(playing)
  return mount(RecordedTalk, { attachTo: document.body })
}

describe('the recorded talk', () => {
  test('serves the recording and both its tracks from the site, captions on by default', () => {
    const talk = mounted()
    expect(talk.find('source').attributes()).toMatchObject({ src: `/under/recording/${RECORDING.file}`, type: 'video/webm' })
    expect(talk.findAll('track').map(track => [track.attributes('kind'), track.attributes('src')])).toStrictEqual([
      ['captions', '/under/recording/captions.vtt'],
      ['chapters', '/under/recording/chapters.vtt']
    ])
    expect(talk.find('video').attributes()).toHaveProperty('controls')
  })

  test('lists a chapter for each slide and marks the one the recording stands in', () => {
    const talk = mounted(RECORDING.slides[2]![1])
    const rows = talk.findAll('ol')[0]!.findAll('button')
    expect(rows).toHaveLength(RECORDING.slides.length)
    expect(rows.map(row => row.attributes('aria-current') === 'true').indexOf(true)).toBe(2)
  })

  test('seeks to a chapter on a press and sets the moment in the address', async () => {
    const talk = mounted()
    await nextTick()
    await talk.findAll('ol')[0]!.findAll('button')[3]!.trigger('click')
    expect(media.currentTime.value).toBe(RECORDING.slides[3]![0])
    talk.find('video').element.dispatchEvent(new Event('seeked'))
    expect(window.location.hash).toBe(`#t=${RECORDING.slides[3]![0]}`)
  })

  test('marks the line being spoken and seeks to a line on a press', async () => {
    const talk  = mounted(RECORDING.lines[2]!.at + 0.01)
    const lines = talk.findAll('ol')[1]!.findAll('button')
    expect(lines.map(line => line.attributes('aria-current') === 'true').indexOf(true)).toBe(2)
    await lines[5]!.trigger('click')
    expect(media.currentTime.value).toBe(RECORDING.lines[5]!.at)
  })

})

describe('the recorded talk\'s figure and address', () => {
  test('opens at the moment a shared address carries', async () => {
    window.history.replaceState(null, '', '/background/talk#t=12.5')
    const talk = mounted()
    await nextTick()
    const video = talk.find('video').element
    let held    = 0
    Object.defineProperty(video, 'currentTime', { get: () => held, set: (seconds: number) => { held = seconds } })
    video.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    expect(held).toBe(12.5)
  })

  test('holds the reader\'s beat while paused, steps it from the figure\'s controls, and takes it back on play', async () => {
    const talk   = mounted(RECORDING.slides[1]![0])
    const status = (): string => talk.find('[aria-live]').text()
    expect(status()).toBe('Who Reads Maine’s Tide, beat 1')
    const [back, next] = talk.findAll('figcaption button')
    expect(back!.attributes()).not.toHaveProperty('disabled')
    await next!.trigger('click')
    expect(status()).toBe('Who Reads Maine’s Tide, beat 2')
    media.playing.value = true
    await nextTick()
    expect(next!.attributes()).toHaveProperty('disabled')
    expect(status()).toBe('Who Reads Maine’s Tide, beat 1')
    media.playing.value = false
    await nextTick()
    await back!.trigger('click')
    expect(status()).toBe('Opening, beat 3')
  })

  test('hands the figure to the page\'s stage at the stop the recording stands at', () => {
    mounted(RECORDING.slides[4]![2])
    const stop = staged.mock.calls.at(-1)![1] as () => unknown
    expect(stop()).toStrictEqual({ beat: 2, slide: 4 })
  })

  test('stops holding a beat once the reader seeks the recording', async () => {
    const talk = mounted(RECORDING.slides[1]![0])
    await nextTick()
    await talk.findAll('figcaption button')[1]!.trigger('click')
    talk.find('video').element.dispatchEvent(new Event('seeking'))
    await nextTick()
    expect(talk.find('[aria-live]').text()).toBe('Who Reads Maine’s Tide, beat 1')
  })
})
