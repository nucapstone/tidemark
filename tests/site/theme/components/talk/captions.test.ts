// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { shallowRef } from 'vue'

import { BeatCaption, cueOf } from '../../../../../docs/.vitepress/theme/components/talk/captions.tsx'
import { CHAPTERS, clock } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { test } from '../../../common/harness/mounting.ts'

describe('the words linked to each fact', () => {
  const cases = CHAPTERS.flatMap(chapter =>
    chapter.beats.flatMap(beat => {
      const facts = cueOf(chapter, beat.index).facts
      return facts.map((fact, index) => ({ beat, chapter, fact, facts, index }))
    })
  )
  test.each(cases)(
    'highlights the words of $fact.label at $beat.globalAt independently',
    async ({ beat, chapter, fact, facts, index }) => {
      const caption = mount(BeatCaption, {
        props: {
          beat,
          chapter,
          facts,
          onPlayFrom: vi.fn<(seconds: number) => void>(),
          onSeek: vi.fn<(seconds: number) => void>(),
          playing: false,
          selected: shallowRef(),
          spoken: -1,
          time: beat.globalAt
        }
      })
      const button = caption.findAll('button.tm-talk-fact')[index]!
      await button.trigger('click')
      expect(caption.findAll('button[aria-pressed="true"]')).toHaveLength(1)
      const highlights = caption.findAll('.tm-talk-highlight').map(span => span.text())
      expect(new Set(highlights)).toEqual(new Set(fact.phrases))
      await button.trigger('click')
      expect(caption.find('.tm-talk-highlight').exists()).toBe(false)
    }
  )

  test('inks the words as they are said, lights each card, and plays from it', async () => {
    const chapter = CHAPTERS[3]!
    const beat = chapter.beats[1]!
    const from = vi.fn<(seconds: number) => void>()
    const caption = mount(BeatCaption, {
      props: {
        beat,
        chapter,
        facts: cueOf(chapter, 1).facts,
        onPlayFrom: from,
        onSeek: vi.fn<(seconds: number) => void>(),
        playing: true,
        selected: shallowRef(),
        spoken: -1,
        time: 0
      }
    })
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
    const caption = mount(BeatCaption, {
      props: {
        beat: chapter.beats[1]!,
        chapter,
        facts: cueOf(chapter, 1).facts,
        onPlayFrom: vi.fn<(seconds: number) => void>(),
        onSeek: vi.fn<(seconds: number) => void>(),
        playing: false,
        selected: shallowRef(),
        spoken: -1,
        time: 0
      }
    })
    const card = caption.get('.tm-talk-card')
    const quote = card.get('.tm-talk-quote')
    Object.defineProperties(quote.element, { clientHeight: { value: 40 }, scrollHeight: { value: 80 } })
    await card.trigger('mouseenter')
    expect(quote.attributes('data-more')).toBe('')
    quote.element.scrollTop = 40
    await quote.trigger('scroll')
    expect(quote.attributes('data-more')).toBeUndefined()
  })

  test('names the radar gauge in the pair that misses both thresholds', () => {
    expect(cueOf(CHAPTERS[8]!, 3).facts.find(f => f.label === 'OFFSET + MAD')?.value).toBe('Fore River · Machias radar')
  })
})
