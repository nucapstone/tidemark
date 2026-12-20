// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick }             from 'vue'

import { RECORDING }                 from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { cueOf }                     from '../../../../../docs/.vitepress/theme/components/talk/captions.tsx'
import { CHAPTERS, said }            from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { RecordedTalk }              from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'
import { frames, test }              from '../../../common/harness/mounting.ts'

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))
vi.mock('../../../../../docs/.vitepress/theme/components/talk/stage.ts', () => ({ useStage: vi.fn<() => void>() }))

async function drive(audio: HTMLAudioElement, seconds?: number, playing?: boolean): Promise<void> {
  if (seconds !== undefined) { audio.currentTime = seconds; audio.dispatchEvent(new Event('timeupdate')) }
  if (playing !== undefined) {
    Object.defineProperty(audio, 'paused', { configurable: true, value: !playing, writable: true })
    audio.dispatchEvent(new Event(playing ? 'play' : 'pause'))
  }
  await nextTick()
}

async function mounted(seconds = 0, playing = false) {
  const talk  = mount(RecordedTalk, { attachTo: document.body })
  const audio = talk.get('audio').element
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: seconds, writable: true })
  await nextTick()
  if (seconds || playing) await drive(audio, seconds || undefined, playing || undefined)
  return talk
}

describe('rail and tape transport', () => {
  test('scrubs along the vertical rail and horizontal tape via pointer events', async () => {
    const talk   = await mounted()
    const audio  = talk.get('audio').element
    const vfield = talk.get('.tm-talk-vfield')
    vi.spyOn(vfield.element, 'getBoundingClientRect').mockReturnValue({
      bottom: 600, height: 600, left: 0, right: 80, toJSON: () => ({}), top: 0, width: 80, x: 0, y: 0
    })
    await vfield.trigger('pointerdown', { button: 0, clientY: 300, pointerId: 1 })
    await vfield.trigger('pointermove', { clientY: 360, pointerId: 1 })
    expect(talk.find('.tm-talk-vtip').exists()).toBe(true)
    await vfield.trigger('pointerup', { clientY: 360, pointerId: 1 })
    await vfield.trigger('pointerleave')
    expect(audio.currentTime).toBeCloseTo(RECORDING.duration * 0.6, 1)
    expect(talk.find('.tm-talk-vtip').exists()).toBe(false)

    const tfield = talk.get('.tm-talk-tfield')
    vi.spyOn(tfield.element, 'getBoundingClientRect').mockReturnValue({
      bottom: 50, height: 50, left: 0, right: 400, toJSON: () => ({}), top: 0, width: 400, x: 0, y: 0
    })
    await tfield.trigger('pointerdown', { button: 0, clientX: 100, pointerId: 2 })
    await tfield.trigger('pointermove', { clientX: 120, pointerId: 2 })
    expect(talk.find('.tm-talk-ttip').exists()).toBe(true)
    await tfield.trigger('pointerup', { clientX: 120, pointerId: 2 })
    await tfield.trigger('pointerleave')
    expect(audio.currentTime).toBeCloseTo(RECORDING.duration * 0.3, 1)
  })

  test('toggles audio playback and mute from rail controls', async () => {
    const talk  = await mounted()
    const audio = talk.get('audio').element
    const play  = vi.spyOn(audio, 'play').mockResolvedValue()
    const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
    const btn   = talk.get('button.tm-talk-play-sq')
    await btn.trigger('click')
    expect(play).toHaveBeenCalledOnce()
    await drive(audio, undefined, true)
    await btn.trigger('click')
    expect(pause).toHaveBeenCalledOnce()
    await talk.get('button[aria-label="Mute audio"]').trigger('click')
    expect(audio.muted).toBe(true)
  })
})

describe('annotated captions and transcript', () => {
  test('renders annotated spoken captions and toggles semantic fact-token highlighting', async () => {
    const talk    = await mounted(RECORDING.slides[6]![2])
    const caption = talk.get('p.tm-talk-caption')
    expect(caption.text()).toBe(said(CHAPTERS[6]!.beats[2]!))
    expect(caption.findAll('strong.tm-talk-tok').length).toBeGreaterThan(0)
    const facts = talk.findAll('button.tm-talk-fact')
    await facts[0]!.trigger('click')
    expect(caption.attributes('data-focus')).toBe('datum')
    await facts[0]!.trigger('click')
    expect(caption.attributes('data-focus')).toBeUndefined()
    expect(cueOf({ ...CHAPTERS[0]!, n: 99 }, 0).facts[0]?.label).toBe('BEAT')
  })

  test('opens the transcript sheet, seeks on beat click, and closes cleanly', async () => {
    const talk   = await mounted(RECORDING.slides[2]![1]! + 0.01)
    const toggle = talk.get('.tm-talk-rail button[aria-controls]')
    await toggle.trigger('click')
    const sheet = talk.get('section[aria-label="Transcript"]')
    const beats = sheet.findAll('button.tm-talk-tbeat')
    expect(sheet.attributes('id')).toBe(toggle.attributes('aria-controls'))
    expect(beats.find(btn => btn.attributes('aria-current') === 'true')?.text()).toContain(CHAPTERS[2]!.beats[1]!.name)
    await beats[0]!.trigger('click')
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.slides[0]![0])
    await talk.get('button[aria-label="Close transcript"]').trigger('click')
    frames(1 / 60)
    await nextTick()
    expect(sheet.attributes()).toHaveProperty('hidden')
  })

  test('silences caption live announcements while playing and restores them on pause', async () => {
    const talk = await mounted(RECORDING.lines[2]!.at, true)
    expect(talk.get('article div[aria-live]').attributes('aria-live')).toBe('off')
    await drive(talk.get('audio').element, undefined, false)
    expect(talk.get('article div[aria-live]').attributes('aria-live')).toBe('polite')
  })
})

describe('beat navigation and keyboard shortcuts', () => {
  test('steps beats with foot buttons, beat dots, and the next-slide chip', async () => {
    const talk  = await mounted(RECORDING.slides[1]![0])
    const audio = talk.get('audio').element
    await talk.get('button[aria-label="Next beat"]').trigger('click')
    expect(audio.currentTime).toBe(RECORDING.slides[1]![1])
    await talk.get('button[aria-label="Previous beat"]').trigger('click')
    expect(audio.currentTime).toBe(RECORDING.slides[1]![0])
    await talk.findAll('button.tm-talk-bdot')[2]!.trigger('click')
    expect(audio.currentTime).toBe(RECORDING.slides[1]![2])
    await talk.get('button.tm-talk-next-chip').trigger('click')
    expect(audio.currentTime).toBe(RECORDING.slides[2]![0])
  })

  test('handles slide, beat, mute, transcript, and Space shortcuts cleanly', async () => {
    const talk  = await mounted(RECORDING.slides[2]![0])
    const audio = talk.get('audio').element
    const play  = vi.spyOn(audio, 'play').mockResolvedValue()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }))
    await nextTick()
    expect(audio.currentTime).toBe(RECORDING.slides[3]![0])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '[' }))
    await nextTick()
    expect(audio.currentTime).toBe(RECORDING.slides[2]![0])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }))
    await nextTick()
    expect(audio.currentTime).toBe(RECORDING.slides[2]![1])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await nextTick()
    expect(audio.currentTime).toBe(RECORDING.slides[2]![2])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await nextTick()
    expect(audio.currentTime).toBe(RECORDING.slides[2]![1])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }))
    await nextTick()
    expect(audio.muted).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))
    await nextTick()
    expect(document.activeElement?.classList.contains('tm-talk-tbeat')).toBe(true)
    const btn = talk.get('button[aria-label="Next beat"]').element as HTMLButtonElement
    btn.focus()
    btn.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: ' ' }))
    expect(play).not.toHaveBeenCalled()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: ' ' }))
    expect(play).toHaveBeenCalledOnce()
  })
})
