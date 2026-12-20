// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick }             from 'vue'

import { RECORDING }                 from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { BeatCaption, cueOf }                     from '../../../../../docs/.vitepress/theme/components/talk/captions.tsx'
import { CHAPTERS }            from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { RecordedTalk }              from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'
import { frames, test }              from '../../../common/harness/mounting.ts'

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))
vi.mock('../../../../../docs/.vitepress/theme/components/talk/stage.ts', () => ({ useStage: vi.fn<() => void>() }))

/** Let a control handle the key before the talk's document shortcuts see it. */
async function pressed(target: Element, key: string, options: KeyboardEventInit = {}): Promise<boolean> {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...options })
  target.dispatchEvent(event)
  await nextTick()
  return event.defaultPrevented
}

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

describe('keyboard seeking', () => {
  test('seeks in seconds and tenths without also stepping beats, keeping both sliders in sync', async () => {
    const talk  = await mounted(12, true)
    const audio = talk.get('audio').element
    const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
    const rail  = talk.get('[role="slider"][aria-orientation="vertical"]')
    const tape  = talk.get('[role="slider"][aria-orientation="horizontal"]')
    expect(await pressed(rail.element, 'ArrowRight')).toBe(true)
    expect(pause).toHaveBeenCalledOnce()
    expect(tape.attributes('aria-valuenow')).toBe('13')
    await pressed(tape.element, 'ArrowLeft', { shiftKey: true })
    expect(rail.attributes('aria-valuenow')).toBe('12.9')
    expect(location.hash).toBe('#t=12.9')
    expect(await pressed(tape.element, 'ArrowLeft', { altKey: true })).toBe(false)
    expect(await pressed(rail.element, 'Tab')).toBe(false)
    expect(audio.currentTime).toBe(12.9)
  })

  test('respects the ends of the recording for both slider and chapter shortcuts', async () => {
    const talk   = await mounted()
    const slider = talk.get('[role="slider"]').element
    const audio  = talk.get('audio').element
    await pressed(document.body, 'ArrowLeft')
    await pressed(document.body, '[')
    expect(location.hash).toBe('')
    await pressed(slider, 'End')
    await pressed(document.body, 'ArrowRight')
    await pressed(document.body, ']')
    expect(audio.currentTime).toBe(RECORDING.duration)
    expect(talk.get('[aria-label="Next beat"]').attributes()).toHaveProperty('disabled')
    await pressed(slider, 'Home')
    expect(audio.currentTime).toBe(0)
  })
})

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
})

describe('pointer and audio controls', () => {
  test.each(['pointercancel', 'lostpointercapture'])('settles the initiating pointer on %s using its original geometry', async event => {
    const talk  = await mounted()
    const field = talk.get('.tm-talk-vfield')
    const rect  = vi.spyOn(field.element, 'getBoundingClientRect')
    rect.mockReturnValue(new DOMRect(0, 0, 80, 500))
    await field.trigger('pointerdown', { button: 0, clientY: 100, pointerId: 7 })
    rect.mockReturnValue(new DOMRect(0, 0, 80, 550))
    await field.trigger('pointerup', { clientY: 210, pointerId: 8 })
    await field.trigger('pointermove', { clientY: 250, pointerId: 7 })
    await field.trigger(event, { clientY: 0, pointerId: 7 })
    await field.trigger('pointermove', { clientY: 400, pointerId: 7 })
    expect(talk.get('audio').element.currentTime).toBeCloseTo(RECORDING.duration / 2)
    expect(location.hash).toBe(`#t=${RECORDING.duration / 2}`)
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
  test.each(['Enter', ' '])('seeks a caption once on %j without starting playback', async key => {
    const talk  = await mounted()
    const audio = talk.get('audio').element
    const play  = vi.spyOn(audio, 'play').mockResolvedValue()
    const line  = talk.get('.tm-talk-line').element
    expect(await pressed(line, 'Tab')).toBe(false)
    expect(audio.currentTime).toBe(0)
    expect(await pressed(line, key)).toBe(true)
    expect(audio.currentTime).toBe(RECORDING.lines[0]!.at)
    await drive(audio, audio.currentTime + 1)
    expect(await pressed(line, key, { repeat: true })).toBe(true)
    expect(audio.currentTime).toBe(RECORDING.lines[0]!.at + 1)
    expect(play).not.toHaveBeenCalled()
  })

  const cases = CHAPTERS.flatMap(chapter => chapter.beats.flatMap(beat => {
    const facts = cueOf(chapter, beat.index).facts
    return facts.map((fact, index) => ({ beat, fact, facts, index }))
  }))
  test.each(cases)('highlights the words of $fact.label at $beat.globalAt independently', async ({ beat, fact, facts, index }) => {
    const caption = mount(BeatCaption, { props: { beat, facts, onSeek: vi.fn<(seconds: number) => void>(), playing: false, spoken: -1 } })
    const button = caption.findAll('button')[index]!
    await button.trigger('click')
    expect(caption.findAll('button[aria-pressed="true"]')).toHaveLength(1)
    const highlights = caption.findAll('.tm-talk-highlight').map(span => span.text())
    expect(new Set(highlights)).toEqual(new Set(fact.phrases))
    await button.trigger('click')
    expect(caption.find('.tm-talk-highlight').exists()).toBe(false)
  })

  test('names the radar gauge in the pair that misses both thresholds', () => {
    expect(cueOf(CHAPTERS[8]!, 3).facts.find(f => f.label === 'OFFSET + MAD')?.value).toBe('Fore River · Machias radar')
  })

  test('keeps the spoken line selectable across visual beat boundaries', async () => {
    const talk = await mounted(304)
    const line = talk.get('.tm-talk-caption [aria-current]')
    expect(line.text()).toContain('Across five anchors')
    await line.trigger('click')
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.lines[81]!.at)
  })
})

describe('transcript and announcements', () => {
  test('opens the transcript sheet, seeks on line click, and closes cleanly', async () => {
    const talk   = await mounted(RECORDING.lines[23]!.at)
    const toggle = talk.get('.tm-talk-rail button[aria-controls]')
    await toggle.trigger('click')
    const sheet = talk.get('section[aria-label="Transcript"]')
    const lines = sheet.findAll('button.tm-talk-tbeat')
    expect(lines).toHaveLength(RECORDING.lines.length)
    expect(sheet.attributes('id')).toBe(toggle.attributes('aria-controls'))
    expect(lines[23]!.attributes('aria-current')).toBe('true')
    await lines[3]!.trigger('click')
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.lines[3]!.at)
    expect(lines[3]!.attributes('aria-current')).toBe('true')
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

describe('keyboard navigation across the talk', () => {
  test('steps between the last beat of a slide and the first of the next', async () => {
    const talk  = await mounted(RECORDING.slides[1]![0])
    const audio = talk.get('audio').element
    await pressed(document.body, 'ArrowLeft')
    expect(audio.currentTime).toBe(RECORDING.slides[0]!.at(-1))
    await pressed(document.body, 'ArrowRight')
    expect(audio.currentTime).toBe(RECORDING.slides[1]![0])
  })

  test('pans an enlarged slide with the arrows and returns them to beat navigation when it fits', async () => {
    const talk  = await mounted()
    const slide = talk.get<HTMLElement>('[aria-label="Slide"]').element
    const zoom  = talk.get('[aria-label="Zoom slide"]')
    await zoom.trigger('click')
    expect(slide.tabIndex).toBe(0)
    expect(zoom.attributes('title')).toBe('Fit slide')
    Object.defineProperty(slide, 'scrollWidth', { value: 800, writable: true })
    expect(await pressed(slide, 'Tab')).toBe(false)
    await pressed(slide, 'ArrowRight')
    expect(slide.scrollLeft).toBe(48)
    await pressed(slide, 'ArrowLeft')
    expect(slide.scrollLeft).toBe(0)
    expect(location.hash).toBe('')
    await zoom.trigger('click')
    Object.defineProperty(slide, 'scrollWidth', { value: slide.clientWidth })
    await pressed(slide, 'ArrowRight')
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.slides[0]![1])
  })

  test('leaves modified keys and outside controls alone and suppresses held toggles', async () => {
    const talk = await mounted()
    const link = document.createElement('a')
    document.body.append(link)
    expect(await pressed(link, 'm')).toBe(false)
    expect(await pressed(document.body, 'm', { ctrlKey: true })).toBe(false)
    expect(await pressed(document.body, 'M', { repeat: true })).toBe(true)
    expect(talk.get('audio').element.muted).toBe(false)
    expect(await pressed(document.body, '9')).toBe(false)
    expect(location.hash).toBe('')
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
