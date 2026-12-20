// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick } from 'vue'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { localTime } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { RecordedTalk } from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'
import { test } from '../../../common/harness/mounting.ts'

const staged = vi.hoisted(() => vi.fn<(...shown: unknown[]) => void>())

vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))
vi.mock('../../../../../docs/.vitepress/theme/components/talk/stage.ts', () => ({ useStage: staged }))

async function drive(audio: HTMLAudioElement, seconds?: number, playing?: boolean): Promise<void> {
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

async function mounted(seconds = 0, playing = false) {
  const talk = mount(RecordedTalk, { attachTo: document.body })
  const audio = talk.get('audio').element
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: seconds, writable: true })
  await nextTick()
  if (seconds || playing) await drive(audio, seconds || undefined, playing || undefined)
  return talk
}

describe('the recording and its tracks', () => {
  test('keeps playing through a failed caption track but reports a failed recording until retry', async () => {
    const talk = await mounted(12, true)
    const audio = talk.get('audio').element
    const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
    const play = vi.spyOn(audio, 'play').mockResolvedValue()
    const load = vi.spyOn(audio, 'load').mockImplementation(() => {
      audio.currentTime = 0
    })
    const button = talk.get('.tm-talk-play')
    await talk.get('track').trigger('error')
    expect(pause).not.toHaveBeenCalled()
    expect(button.attributes('aria-pressed')).toBe('true')
    await talk.get('source').trigger('error')
    expect(pause).toHaveBeenCalledOnce()
    expect(talk.get('[role="alert"]').text()).toContain('could not play')
    expect(button.attributes('aria-pressed')).toBe('false')
    Object.defineProperties(audio, {
      NETWORK_NO_SOURCE: { value: 3 },
      networkState: { value: 3 },
      paused: { value: true }
    })
    await button.trigger('click')
    expect(load).toHaveBeenCalledOnce()
    expect(audio.currentTime).toBe(12)
    expect(play).toHaveBeenCalledOnce()
    expect(talk.find('[role="alert"]').exists()).toBe(false)
  })

  test('serves the recording and both its tracks from the site, captions on by default', async () => {
    const talk = await mounted()
    const audio = talk.get('audio')
    expect(audio.get('source').attributes()).toMatchObject({
      src: `/under/recording/${RECORDING.file}`,
      type: 'audio/webm'
    })
    expect(audio.get('track[kind="captions"]').attributes()).toHaveProperty('default')
    const tracks = audio.findAll('track').map(track => [track.attributes('kind'), track.attributes('src')])
    expect(tracks).toStrictEqual([
      ['captions', '/under/recording/captions.vtt'],
      ['chapters', '/under/recording/chapters.vtt']
    ])
  })
})

describe('the recorded talk', () => {
  test.each(['.tm-talk-vblock', '.tm-talk-tblock'])(
    'marks the current chapter and adjacent pairs in %s',
    async selector => {
      const talk = await mounted(RECORDING.slides[2]![1])
      const blocks = talk.findAll(`button${selector}`)
      expect(blocks).toHaveLength(13)
      expect(blocks.findIndex(block => block.attributes('aria-current') === 'true')).toBe(2)
      expect(
        blocks
          .filter(block => block.classes().includes('tm-talk-block-pair'))
          .map(block => block.attributes('aria-label')?.slice(6, 8))
      ).toEqual(['03', '06'])
    }
  )

  test('links desktop stage metadata, active beat ticks, tri-dot TEAM highlights, and attached punctuation', async () => {
    const talk = await mounted(0)
    expect(talk.findAll('[aria-label="Speakers"]').map(node => node.attributes('role'))).toEqual(['group', 'group'])
    expect(talk.findAll('.tm-talk-counter')).toHaveLength(1)
    expect(talk.get('.tm-talk-stage-head .tm-talk-counter').text()).toBe('PLATE 01 / 13 · PART I · THE QUESTION')
    expect(talk.get('.tm-talk-stage-head .tm-talk-mono').text()).toBe('BEAT 01 / 03')
    expect(talk.find('.tm-talk-fdot-tri').exists()).toBe(true)
    await talk.get('button.tm-talk-fk-team').trigger('click')
    expect(
      talk.findAll('.tm-talk-highlight').map(node => node.classes().find(name => name.startsWith('tm-talk-tok-')))
    ).toStrictEqual(['tm-talk-tok-emma', 'tm-talk-tok-kaylee', 'tm-talk-tok-james'])
    expect(talk.get('.tm-talk-caption').text()).toContain('Emma Morse,')
    expect(talk.get('.tm-talk-caption').text()).toContain('James Parkington.')
    await talk.get('button[aria-label="Next beat"]').trigger('click')
    expect(talk.get('.tm-talk-stage-head .tm-talk-mono').text()).toBe('BEAT 02 / 03')
    expect(talk.findAll('.tm-talk-vtick-on')).toHaveLength(1)
    expect(talk.findAll('.tm-talk-ttick-on')).toHaveLength(1)
  })
})

test('jumps from the index and portraits to the corresponding slide and speaker', async () => {
  const talk = await mounted()
  await talk.findAll('.tm-talk-tape .tm-talk-index-step')[2]!.trigger('click')
  await talk.findAll('.tm-talk-bdot')[2]!.trigger('click')
  expect(talk.findAll('.tm-talk-bdot').map(node => node.text())).toEqual(['01', '02', '03', '04', '05'])
  expect(talk.findAll('.tm-talk-fkey').map(node => node.text())).toEqual(['DATUM', 'CHAIN', 'VARIABLE'])
  await talk.get('.tm-talk-rail .tm-talk-face').trigger('click')
  expect(talk.get('audio').element.currentTime).toBe(0)
})

describe('the slide timeline and caption', () => {
  test('leaves the closing phrase inline with its comma so the words can wrap', async () => {
    const talk = await mounted(RECORDING.slides[12]![0])
    const phrase = talk.get('.tm-talk-tok-key.tm-talk-tok-tight')
    expect(phrase.text()).toBe("a satellite can already do the survey crew's job")
    expect(phrase.element.parentElement).toBe(phrase.element.closest('.tm-talk-line'))
    expect(phrase.element.nextSibling?.textContent).toMatch(/^,/u)
  })

  const chapters = RECORDING.slides.map(([at], index) => ({ at, index }))
  test.each(chapters)(
    'jumps to slide $index at $at from the vertical rail and sets the address',
    async ({ at, index }) => {
      const talk = await mounted()
      const audio = talk.get('audio').element
      const block = talk.findAll('button.tm-talk-vblock')[index]!
      await block.trigger('click')
      expect(audio.currentTime).toBe(at)
      expect(block.attributes('aria-current')).toBe('true')
      expect(window.location.hash).toBe(`#t=${at}`)
    }
  )
})

describe('chapter gestures', () => {
  test('lets a tap with slight movement play the selected chapter from its start', async () => {
    const talk = await mounted()
    const audio = talk.get('audio').element
    const play = vi.spyOn(audio, 'play').mockResolvedValue()
    const tape = talk.get('.tm-talk-tfield')
    const block = tape.findAll('button')[1]!
    vi.spyOn(tape.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 50))
    await block.trigger('pointerdown', { button: 0, clientX: 40, clientY: 10, pointerId: 1 })
    await block.trigger('pointermove', { clientX: 42, clientY: 11, pointerId: 1 })
    await block.trigger('pointerup', { clientX: 42, clientY: 11, pointerId: 1 })
    expect(audio.currentTime).toBe(0)
    expect(location.hash).toBe('')
    await block.trigger('click', { detail: 1 })
    expect(audio.currentTime).toBe(RECORDING.slides[1]![0])
    expect(play).toHaveBeenCalledOnce()
  })

  test('suppresses the click after a chapter drag but still accepts keyboard activation', async () => {
    const talk = await mounted()
    const audio = talk.get('audio').element
    const play = vi.spyOn(audio, 'play').mockResolvedValue()
    const rail = talk.get('.tm-talk-vfield')
    const block = rail.get('button')
    vi.spyOn(rail.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 80, 500))
    await block.trigger('pointerdown', { button: 0, clientX: 10, clientY: 12, pointerId: 1 })
    await block.trigger('pointermove', { clientX: 10, clientY: 200, pointerId: 1 })
    expect(audio.currentTime).toBeCloseTo(RECORDING.duration * 0.4)
    expect(location.hash).toBe('')
    await block.trigger('pointerup', { clientY: 250, pointerId: 1 })
    await block.trigger('click', { detail: 1 })
    expect(play).not.toHaveBeenCalled()
    expect(location.hash).toBe(`#t=${RECORDING.duration / 2}`)
    await block.trigger('click', { detail: 0 })
    expect(play).toHaveBeenCalledOnce()
    expect(audio.currentTime).toBe(0)
  })
})

describe('pointer capture on the timelines', () => {
  test('keeps a scrub with its first pointer across both timelines, even outside the rail', async () => {
    const talk = await mounted()
    const rail = talk.get('.tm-talk-vfield')
    const tape = talk.get('.tm-talk-tfield')
    vi.spyOn(rail.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 80, 500))
    vi.spyOn(tape.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 50))
    await rail.trigger('pointerdown', { button: 0, clientY: 250, pointerId: 1 })
    await rail.trigger('pointerleave')
    await rail.trigger('pointermove', { clientY: 400, pointerId: 2 })
    await tape.trigger('pointerdown', { button: 0, clientX: 50, pointerId: 2 })
    await tape.trigger('pointermove', { clientX: 60, pointerId: 2 })
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.duration / 2)
    expect(talk.find('.tm-talk-vtip').exists()).toBe(true)
    expect(talk.find('.tm-talk-ttip').exists()).toBe(false)
    await rail.trigger('pointerup', { clientY: 550, pointerId: 1 })
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.duration)
  })

  test('ignores presses on a hidden timeline and secondary clicks on a visible one', async () => {
    const talk = await mounted(12)
    const tape = talk.get('.tm-talk-tfield')
    const bounds = vi.spyOn(tape.element, 'getBoundingClientRect')
    bounds.mockReturnValue(new DOMRect(0, 0, 0, 0))
    await tape.trigger('pointerdown', { button: 0, clientX: 20, pointerId: 1 })
    bounds.mockReturnValue(new DOMRect(0, 0, 400, 50))
    await tape.trigger('pointerdown', { button: 2, clientX: 20, pointerId: 2 })
    expect(talk.get('audio').element.currentTime).toBe(12)
    expect(talk.find('.tm-talk-ttip').exists()).toBe(false)
  })
})

describe('sharing a moment', () => {
  test('copies the native playhead under the page base, confirming only after the write', async () => {
    history.replaceState(null, '', '/under/background/talk?from=site#t=1')
    const pending = Promise.withResolvers<void>()
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValue(pending.promise)
    const talk = await mounted()
    Object.defineProperty(talk.get('audio').element, 'currentTime', {
      configurable: true,
      get: () => 79.4567,
      set: () => {}
    })
    await talk.get('button[aria-label="Copy link"]').trigger('click')
    await talk.get('button[aria-label="Copy link"]').trigger('click')
    expect(write).toHaveBeenCalledOnce()
    expect(write).toHaveBeenCalledWith(`${location.origin}/under/background/talk?from=site#t=79.457`)
    expect(talk.text()).not.toContain('Copied')
    pending.resolve()
    await flushPromises()
    expect(talk.text()).toContain('Copied #t=79.457')
  })

  test('offers a stable link for manual copying if the clipboard refuses the write', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    const talk = await mounted()
    const audio = talk.get('audio').element
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 9 })
    await talk.get('button[aria-label="Copy link"]').trigger('click')
    await flushPromises()
    const field = talk.get<HTMLInputElement>('input[aria-label="Link to this moment"]')
    await field.trigger('keydown', { key: 'ArrowRight' })
    expect(audio.currentTime).toBe(9)
    expect([field.element.value, field.element.readOnly]).toStrictEqual([new URL('#t=9', location.href).href, true])
    expect(talk.text()).not.toContain('Copied')
  })
})

describe('shared address and stage', () => {
  test('focuses the first line of the slide when the transcript opens during a transition', async () => {
    const talk = await mounted(RECORDING.slides[1]![0])
    await talk.get('.tm-talk-bar [aria-label="Open transcript"]').trigger('click')
    const sheet = talk.get('[aria-label="Transcript"]')
    expect(sheet.find('[aria-current]').exists()).toBe(false)
    expect(document.activeElement).toBe(sheet.get('.tm-talk-tslide-on button').element)
  })

  test('opens at the moment a shared address carries and hands the stop to the stage', async () => {
    window.history.replaceState(null, '', '/background/talk#t=12.5')
    const talk = await mounted()
    const audio = talk.find('audio').element
    let held = 0
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get: () => held,
      set: (seconds: number) => {
        held = seconds
      }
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
    const last = { beat: 3, slide: 11 }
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
  const pages = import.meta.glob<string>('../../../../../docs/pages/{index,background/index,background/talk}.md', {
    eager: true,
    import: 'default',
    query: '?raw'
  })
  test('reads every page that links the talk', () => {
    expect(Object.keys(pages)).toHaveLength(3)
  })
  test.each(Object.entries(pages))('%s names the release the recording comes from', (_, text) => {
    expect(text.match(/\d+\.\d+\.\d+/gu)).toContain(RECORDING.release)
    expect(text).toContain(`as of \`${RECORDING.release}\``)
  })
})
