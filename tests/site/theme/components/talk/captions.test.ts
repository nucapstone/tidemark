// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { shallowRef } from 'vue'

import { BeatCaption, cueOf } from '../../../../../docs/.vitepress/theme/components/talk/captions.tsx'
import { CHAPTERS } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { test } from '../../../common/harness/mounting.ts'

describe('the words linked to each fact', () => {
  const cases = CHAPTERS.flatMap(chapter =>
    chapter.beats.flatMap(beat => {
      const facts = cueOf(chapter, beat.index).facts
      return facts.map((fact, index) => ({ beat, fact, facts, index, speaker: chapter.speaker }))
    })
  )
  test.each(cases)(
    'highlights the words of $fact.label at $beat.globalAt independently',
    async ({ beat, fact, facts, index, speaker }) => {
      const caption = mount(BeatCaption, {
        props: {
          beat,
          facts,
          onSeek: vi.fn<(seconds: number) => void>(),
          playing: false,
          selected: shallowRef(),
          speaker,
          spoken: -1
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

  test('names the radar gauge in the pair that misses both thresholds', () => {
    expect(cueOf(CHAPTERS[8]!, 3).facts.find(f => f.label === 'OFFSET + MAD')?.value).toBe('Fore River · Machias radar')
  })
})
