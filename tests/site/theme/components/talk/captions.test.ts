// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { shallowRef } from 'vue'

import { BeatCaption, cueOf } from '../../../../../docs/.vitepress/theme/components/talk/captions.tsx'
import { CHAPTERS, clock } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { test } from '../../../common/harness/mounting.ts'

/** The height of a caption's line, in CSS pixels. */
const LINE = 20

/**
 * Mounts one beat's caption, silent and at the recording's start unless `props`
 * says otherwise.
 */
function captioned(
  beat: (typeof CHAPTERS)[number]['beats'][number],
  chapter: (typeof CHAPTERS)[number],
  props: { onPlayFrom?: (seconds: number) => void; playing?: boolean; time?: number } = {}
) {
  return mount(BeatCaption, {
    props: {
      beat,
      chapter,
      facts: cueOf(chapter, beat.index).facts,
      onPlayFrom: vi.fn<(seconds: number) => void>(),
      onSeek: vi.fn<(seconds: number) => void>(),
      playing: false,
      selected: shallowRef(),
      spoken: -1,
      time: 0,
      ...props
    }
  })
}

/**
 * Mounts the caption of a `beat` after its chapter's first, each of its timed
 * lines on a row of its own, in a room two and a half rows high.
 */
async function overfilled(beat: (typeof CHAPTERS)[number]['beats'][number], chapter: (typeof CHAPTERS)[number]) {
  const caption = captioned(chapter.beats[0]!, chapter)
  const box = caption.get<HTMLElement>('.tm-talk-caption')
  const held = box.element
  document.body.append(caption.element)
  held.style.lineHeight = `${LINE}px`
  Object.defineProperties(held, {
    clientHeight: { get: () => Number(held.style.maxHeight.replace('px', '')) || 2.5 * LINE },
    scrollHeight: { value: beat.lines.length * LINE }
  })
  vi.spyOn(Range.prototype, 'getBoundingClientRect').mockImplementation(function (this: Range) {
    const row = this.startContainer.parentElement!.closest('.tm-talk-line')!
    const above = [...held.querySelectorAll('.tm-talk-line')].indexOf(row)
    return new DOMRect(0, above * LINE - held.scrollTop, 0, LINE)
  })
  await caption.setProps({ beat, facts: cueOf(chapter, beat.index).facts })
  return { box, caption }
}

describe('the words linked to each fact', () => {
  const cases = CHAPTERS.flatMap(chapter =>
    chapter.beats.flatMap(beat => {
      const facts = cueOf(chapter, beat.index).facts
      return facts.map((fact, index) => ({ beat, chapter, fact, index }))
    })
  )
  test.each(cases)(
    'highlights the words of $fact.label at $beat.globalAt independently',
    async ({ beat, chapter, fact, index }) => {
      const caption = captioned(beat, chapter, { time: beat.globalAt })
      const button = caption.findAll('button.tm-talk-fact')[index]!
      await button.trigger('click')
      expect(caption.findAll('button[aria-pressed="true"]')).toHaveLength(1)
      const highlights = caption.findAll('.tm-talk-highlight').map(span => span.text())
      expect(new Set(highlights)).toEqual(new Set(fact.phrases))
      await button.trigger('click')
      expect(caption.find('.tm-talk-highlight').exists()).toBe(false)
    }
  )

  test('names the radar gauge in the pair that misses both thresholds', () => {
    expect(cueOf(CHAPTERS[8]!, 3).facts.find(f => f.label === 'OFFSET + MAD')?.value).toBe('Fore River · Machias radar')
  })
})

describe('a caption longer than its room', () => {
  const { beat, chapter } = CHAPTERS.flatMap(each =>
    each.beats.slice(1).map(next => ({ beat: next, chapter: each }))
  ).find(each => each.beat.lines.length > 3)!
  const end = (beat.lines.length - 2) * LINE
  const overlong = () => overfilled(beat, chapter)

  test('is cut to a whole number of lines and marked as holding more', async () => {
    const { box } = await overlong()
    expect(box.element.style.maxHeight).toBe(`${2 * LINE}px`)
    expect(box.element.scrollTop).toBe(0)
    expect(box.attributes('data-more')).toBe('')
  })

  test('scrolls to the line being said, and stops at its end', async () => {
    const { box, caption } = await overlong()
    await caption.setProps({ time: beat.lines[1]!.at - 0.01 })
    expect(box.element.scrollTop).toBe(0)
    await caption.setProps({ time: beat.lines[2]!.at - 0.01 })
    expect(box.element.scrollTop).toBe(LINE)
    await caption.setProps({ time: chapter.end })
    expect(box.element.scrollTop).toBe(end)
    expect(box.attributes('data-more')).toBeUndefined()
  })

  test('is marked by where a reader scrolls it by hand', async () => {
    const { box } = await overlong()
    box.element.scrollTop = end
    await box.trigger('scroll')
    expect(box.attributes('data-more')).toBeUndefined()
    box.element.scrollTop = 0
    await box.trigger('scroll')
    expect(box.attributes('data-more')).toBe('')
  })
})

describe('a mounted fact card', () => {
  test('inks the words as they are said, lights each card, and plays from it', async () => {
    const chapter = CHAPTERS[3]!
    const from = vi.fn<(seconds: number) => void>()
    const caption = captioned(chapter.beats[1]!, chapter, { onPlayFrom: from, playing: true })
    const words = caption.get('.tm-talk-caption').text()
    expect(caption.findAll('.tm-talk-heard')).toHaveLength(0)
    expect(caption.findAll('.tm-talk-card-said')).toHaveLength(0)
    await caption.setProps({ time: chapter.end })
    expect(caption.get('.tm-talk-caption').text()).toBe(words)
    expect(
      caption
        .findAll('.tm-talk-heard')
        .map(span => span.text())
        .join('')
    ).not.toBe('')
    expect(caption.findAll('.tm-talk-card-unsaid')).toHaveLength(0)
    const play = caption.get('.tm-talk-popplay')
    await play.trigger('click')
    expect(play.text()).toContain(clock(from.mock.calls[0]![0]))
    await caption.get('.tm-talk-card').trigger('keydown', { key: 'Escape' })
    expect(caption.get('.tm-talk-card').attributes('data-shut')).toBe('')
    await caption.get('.tm-talk-card').trigger('mouseleave')
    expect(caption.get('.tm-talk-card').attributes('data-shut')).toBeUndefined()
  })

  test('marks a card’s quote while more of it lies below its box', async () => {
    const chapter = CHAPTERS[3]!
    const caption = captioned(chapter.beats[1]!, chapter)
    const card = caption.get('.tm-talk-card')
    const quote = card.get('.tm-talk-quote')
    Object.defineProperties(quote.element, { clientHeight: { value: 40 }, scrollHeight: { value: 80 } })
    await card.trigger('mouseenter')
    expect(quote.attributes('data-more')).toBe('')
    quote.element.scrollTop = 40
    await quote.trigger('scroll')
    expect(quote.attributes('data-more')).toBeUndefined()
  })
})
