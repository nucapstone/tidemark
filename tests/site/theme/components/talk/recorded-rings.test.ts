import { describe, expect, test } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { ringsOf } from '../../../../../docs/.vitepress/theme/components/talk/recorded-rings.ts'
import { printed } from '../../../../../docs/classroom/presentations/corner/waves.ts'

describe('a slide’s recorded rings', () => {
  test('hold each column as the wave it was packed from', async () => {
    const [first] = await ringsOf(0)
    expect(first).toStrictEqual(printed([3.85, 290, 80, 4, 95, 1.02, 5, 0.7, 9900]))
  })

  test.for(RECORDING.slides.map((_, index) => index))(
    'are born in order, every measure a number, on slide %i',
    async index => {
      const waves = await ringsOf(index)
      const born = waves.map(wave => wave.born)
      const measures = waves.flatMap(wave => [wave.born, wave.span, wave.thick, wave.end, wave.alpha])
      expect(born).toStrictEqual(born.toSorted((a, b) => a - b))
      expect(measures.filter(measure => !Number.isFinite(measure))).toStrictEqual([])
    }
  )

  test('are read once for every caller', () => {
    expect(ringsOf(1)).toBe(ringsOf(1))
  })
})
