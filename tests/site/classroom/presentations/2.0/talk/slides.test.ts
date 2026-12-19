// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { SLIDES }                        from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { Scene }                         from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { after }                         from '../../../../common/harness/mounting.ts'
import { broken, staged, staging, test } from '../../../../common/presentations/stage.ts'

describe('each slide of the 2.0 talk', () => {
  test.for(SLIDES.map((chapter, index) => ({ chapter, index, name: chapter.slide.name })))(
    'draws every beat of $name through its take with every number a number',
    async ({ chapter }) => {
      staging()
      const host    = Object.assign(document.createElement('div'), { className: 'tk-layer' })
      document.body.append(host)
      const { recording, slide } = chapter
      const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)
      const scene   = new Scene(host, slide, { elapsed })
      onTestFinished(() => { scene.dispose() })
      const odd: string[] = []
      const ends          = [...recording.starts.slice(1), recording.total]
      recording.starts.forEach((start, beat) => {
        const end = ends[beat]!
        scene.go(beat, beat === 0, start * 1000)
        for (const share of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
          scene.frame((start + share * (end - start)) * 1000)
          odd.push(...broken(scene.svg))
        }
      })
      const live = staged(slide)
      live.go(0)
      await after(1000)
      odd.push(...broken(live.svg))
      expect(odd).toStrictEqual([])
    }
  )
})
