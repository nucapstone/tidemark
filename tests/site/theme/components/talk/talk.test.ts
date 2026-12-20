// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick }             from 'vue'

import { RECORDING }    from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { localTime }    from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { RecordedTalk } from '../../../../../docs/.vitepress/theme/components/talk/talk.tsx'
import { frames, test } from '../../../common/harness/mounting.ts'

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
    expect(audio.attributes()).toHaveProperty('controls')
  })

  test('lists a chapter for each slide and marks the one the recording stands in', async () => {
    const talk = await mounted(RECORDING.slides[2]![1])
    const rows = talk.findAll('ol')[0]!.findAll('button')
    expect(rows).toHaveLength(13)
    expect(rows.at(-1)!.findAll('span').map(part => part.text())).toStrictEqual(['13. Closing', 'James · 9:19'])
    expect(rows.map(row => row.attributes('aria-current') === 'true').indexOf(true)).toBe(2)
  })

  const chapters = RECORDING.slides.map(([at], index) => ({ at, index }))
  test.each(chapters)('plays only slide $index from $at and keeps the chapter in the address', async ({ at, index }) => {
    const talk  = await mounted()
    const audio = talk.get('audio').element
    const play  = vi.spyOn(audio, 'play').mockResolvedValue()
    const rows  = talk.findAll('ol')[0]!.findAll('button')
    const row   = rows[index]!
    await row.trigger('click')
    expect(play).toHaveBeenCalledOnce()
    expect([audio.currentTime, talk.find('[role="status"]').text()]).toStrictEqual([at, 'Playing this slide only'])
    expect(row.attributes('aria-current')).toBe('true')
    audio.dispatchEvent(new Event('seeked'))
    expect(window.location.hash).toBe(`#t=${at}`)
  })
})

describe('the transcript', () => {
  test('marks the line being spoken and seeks to a line on a press', async () => {
    const talk   = await mounted(RECORDING.lines[2]!.at + 0.01)
    const toggle = talk.get('button[aria-controls]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    const list  = talk.get('ol[aria-label="Transcript"]')
    const lines = list.findAll('button')
    expect(list.attributes('id')).toBe(toggle.attributes('aria-controls'))
    expect(lines.map(line => line.text())).toStrictEqual(RECORDING.lines.map(line => line.words))
    expect(lines.map(line => line.attributes('aria-current') === 'true').indexOf(true)).toBe(2)
    await lines[5]!.trigger('click')
    expect(talk.get('audio').element.currentTime).toBe(RECORDING.lines[5]!.at)
    await toggle.trigger('click')
    frames(1 / 60)
    await nextTick()
    expect(list.attributes()).toHaveProperty('hidden')
  })

  test('sets the spoken line above the next and clears the words between speakers', async () => {
    const talk = await mounted(RECORDING.lines[2]!.at)
    expect(talk.findAll('p').map(line => line.text())).toStrictEqual([
      RECORDING.lines[2]!.words, `Next · ${RECORDING.lines[3]!.words}`
    ])
    await drive(talk.get('audio').element, RECORDING.voices![0]![1]!)
    expect(talk.findAll('p')).toHaveLength(0)
  })

  test('keeps the focused line in view while another line is spoken', async () => {
    const talk = await mounted(RECORDING.lines[2]!.at, true)
    await talk.get('button[aria-controls]').trigger('click')
    const list = talk.get('ol[aria-label="Transcript"]')
    const far  = list.findAll('button').at(-1)!.element
    far.focus()
    list.element.scrollTop = 4000
    await drive(talk.get('audio').element, RECORDING.lines[3]!.at)
    expect([document.activeElement === far, list.element.scrollTop]).toStrictEqual([true, 4000])
  })
})

describe('listening from the keyboard', () => {
  test('enters the selected chapter at its first line, then the current line during speech', async () => {
    const talk   = await mounted(RECORDING.slides.at(-1)![0])
    const toggle = talk.get('button[aria-controls]')
    await toggle.trigger('click', { detail: 0 })
    const first = RECORDING.lines.find(line => line.at >= RECORDING.slides.at(-1)![0]!)!
    expect(document.activeElement?.textContent).toBe(first.words)
    await toggle.trigger('click', { detail: 0 })
    await drive(talk.get('audio').element, RECORDING.lines.at(-1)!.at)
    await toggle.trigger('click', { detail: 0 })
    expect(document.activeElement?.textContent).toBe(RECORDING.lines.at(-1)!.words)
    expect(talk.get('div[aria-live="polite"]').text()).toBe(RECORDING.lines.at(-1)!.words)
  })

  test('announces the current line alone and leaves focus alone on a pointer press', async () => {
    const talk   = await mounted(RECORDING.lines[2]!.at)
    const toggle = talk.get<HTMLButtonElement>('button[aria-controls]')
    toggle.element.focus()
    await toggle.trigger('click', { detail: 1 })
    expect(document.activeElement).toBe(toggle.element)
    expect(talk.get('div[aria-live="polite"]').text()).toBe(RECORDING.lines[2]!.words)
  })

  test('silences caption live announcements while playing and restores them on pause', async () => {
    const talk = await mounted(RECORDING.lines[2]!.at, true)
    expect(talk.get('div[aria-live]').attributes('aria-live')).toBe('off')
    await drive(talk.get('audio').element, undefined, false)
    expect(talk.get('div[aria-live]').attributes('aria-live')).toBe('polite')
  })

  test('pans a narrow slide viewport with ArrowRight and ArrowLeft', async () => {
    const region = (await mounted()).get<HTMLDivElement>('div[role="region"]')
    Object.defineProperties(region.element, { clientWidth: { configurable: true, value: 360 }, scrollWidth: { configurable: true, value: 736 } })
    await region.trigger('keydown', { key: 'ArrowRight' })
    const right = region.element.scrollLeft
    await Promise.all(['ArrowLeft', 'Enter'].map(key => region.trigger('keydown', { key })))
    Object.defineProperty(region.element, 'scrollWidth', { configurable: true, value: 360 })
    await region.trigger('keydown', { key: 'ArrowRight' })
    expect([right, region.element.scrollLeft]).toStrictEqual([48, 0])
  })
})

describe('sharing a moment', () => {
  test('refreshes the shown share address on seek and pause rather than every timeupdate', async () => {
    const talk  = await mounted(0, true)
    let at      = 0
    const audio = talk.get('audio').element
    Object.defineProperty(audio, 'currentTime', { configurable: true, get: () => at, set: (v: number) => { at = v } })
    const shown = (): string => talk.find('span.wrap-anywhere').text()
    const send  = async (time: number, event: string): Promise<string> => {
      at = time
      audio.dispatchEvent(new Event(event))
      await nextTick()
      return shown()
    }
    expect(shown()).toBe(new URL('#t=0', location.href).href)
    expect(await send(14, 'timeupdate')).toBe(new URL('#t=0', location.href).href)
    Object.defineProperty(audio, 'paused', { configurable: true, value: true })
    expect(await send(14, 'pause')).toBe(new URL('#t=14', location.href).href)
    expect(await send(27, 'seeked')).toBe(new URL('#t=27', location.href).href)
  })

  test('copies the native playhead under the page base, confirming only after the write', async () => {
    history.replaceState(null, '', '/under/background/talk?from=site#t=1')
    const pending = Promise.withResolvers<void>()
    const write   = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValue(pending.promise)
    const talk    = await mounted()
    Object.defineProperty(talk.get('audio').element, 'currentTime', { configurable: true, get: () => 79.4567, set: () => {} })
    await talk.findAll('button').find(button => button.text() === 'Copy link')!.trigger('click')
    expect(write).toHaveBeenCalledWith(`${location.origin}/under/background/talk?from=site#t=79.457`)
    expect(talk.text()).not.toContain('Copied')
    pending.resolve()
    await flushPromises()
    expect(talk.text()).toContain('Copied')
  })

  test('offers a stable link for manual copying if the clipboard refuses the write', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    const talk  = await mounted()
    const audio = talk.get('audio').element
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 9 })
    await talk.findAll('button').find(button => button.text() === 'Copy link')!.trigger('click')
    await flushPromises()
    Object.defineProperty(audio, 'currentTime', { configurable: true, get: () => 10, set: () => {} })
    audio.dispatchEvent(new Event('timeupdate'))
    await nextTick()
    const field = talk.get<HTMLInputElement>('input[aria-label="Link to this moment"]')
    expect([field.element.value, field.element.readOnly]).toStrictEqual([new URL('#t=9', location.href).href, true])
    expect(talk.text()).not.toContain('Copied')
  })
})

describe('one slide at a time', () => {
  test('plays only the selected slide on request and releases the limit on pause', async () => {
    const talk  = await mounted(RECORDING.slides[2]![1])
    const audio = talk.get('audio').element
    const play  = vi.spyOn(audio, 'play').mockResolvedValue()
    await talk.findAll('button').find(button => button.text() === 'Play this slide')!.trigger('click')
    expect(play).toHaveBeenCalledOnce()
    expect(audio.currentTime).toBe(RECORDING.slides[2]![0])
    expect(talk.get('[role="status"]').text()).toBe('Playing this slide only')
    audio.dispatchEvent(new Event('pause'))
    await nextTick()
    expect(talk.find('[role="status"]').exists()).toBe(false)
  })
})

describe('the recorded talk\'s figure and address', () => {
  test('opens at the moment a shared address carries', async () => {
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
  })

  test('steps a paused figure and follows the recording again on play', async () => {
    const talk   = await mounted(RECORDING.slides[1]![0])
    const status = (): string => talk.find('[aria-live]').text()
    expect(status()).toBe('Who reads Maine\'s tide, beat 1')
    const [back, next] = talk.findAll('figcaption button')
    expect(back!.attributes()).not.toHaveProperty('disabled')
    await next!.trigger('click')
    expect(status()).toBe('Who reads Maine\'s tide, beat 2')
    await drive(talk.get('audio').element, undefined, true)
    expect(next!.attributes()).toHaveProperty('disabled')
    expect(status()).toBe('Who reads Maine\'s tide, beat 1')
    await drive(talk.get('audio').element, undefined, false)
    await back!.trigger('click')
    expect(status()).toBe('Opening, beat 3')
  })

  test('hands the figure to the page\'s stage at the stop the recording stands at', async () => {
    await mounted(RECORDING.slides[4]![2])
    const stop = staged.mock.calls.at(-1)![1] as () => unknown
    expect(stop()).toStrictEqual({ beat: 2, slide: 4 })
  })

  test('stops holding a beat once the reader seeks the recording', async () => {
    const talk = await mounted(RECORDING.slides[1]![0])
    await talk.findAll('figcaption button')[1]!.trigger('click')
    talk.find('audio').element.dispatchEvent(new Event('seeking'))
    await nextTick()
    expect(talk.find('[aria-live]').text()).toBe('Who reads Maine\'s tide, beat 1')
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
