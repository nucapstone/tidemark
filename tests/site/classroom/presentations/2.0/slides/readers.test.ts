// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { CUE, TAKE, spoken } from '../../../../../../docs/classroom/presentations/2.0/slides/readers-motion.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { broken, staging, test } from '../../../../common/presentations/stage.ts'

const { recording, slide } = SLIDES[1]!

const HEADING = ['WHY IT MATTERS', 'Who reads Maine’s tide']
const PRICES = ['$100', '$1K', '$10K', '$100K', '$1M']
const STORM = ['+30 cm', 'Machias, January 2024', 'over the federal gauge 20 km east']
const TRACES = ['Machias', 'Federal']

const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)

/**
 * Slide 2 as the talk's page plays it, drawn at the second of the take the
 * playhead stands at.
 */
function recorded(): { scene: Scene; seek: (t: number) => void } {
  const host = document.createElement('div')
  document.body.append(host)
  const scene = new Scene(host, slide, { elapsed })
  onTestFinished(() => {
    scene.dispose()
  })
  return {
    scene,
    seek(t) {
      scene.go(
        recording.starts.findLastIndex(start => start <= t),
        true,
        t * 1000
      )
    }
  }
}

/**
 * The words a viewer reads on `svg`, those on a part faded out left aside.
 */
function words(svg: SVGSVGElement): string[] {
  const shown = (part: Element | null): number =>
    part === null || part === svg
      ? 1
      : part.getAttribute('visibility') === 'hidden'
        ? 0
        : Number((part as SVGElement).style.opacity || 1) * shown(part.parentElement)
  return [...svg.querySelectorAll('text')].filter(text => shown(text) > 0.3).map(text => text.textContent)
}

/**
 * Every part of `svg` as written, each id the page gave it left out.
 */
const written = (svg: SVGSVGElement): string => svg.innerHTML.replaceAll(/(tkband|tksea|tkvee)\d+/gu, '$1')

describe('slide 2 of the 2.0 talk', () => {
  test.for([
    {
      read: [...HEADING, '20 km', 'Two gauges, one coast', 'Machias, and the federal gauge east of it', ...TRACES],
      t: 6,
      when: 'the two gauges are named'
    },
    {
      read: [...HEADING, '16', 'Forecast points, 2022', 'thinning out to the east', ...TRACES],
      t: 14.94,
      when: 'the forecast beat ends'
    },
    {
      read: [...HEADING, ...PRICES, '5', 'NOAA stations in Maine', '$75,000 to over $1,000,000 each', ...TRACES],
      t: 23.6,
      when: 'the cost beat ends'
    },
    {
      read: [...HEADING, ...TRACES, 'Dike crest', ...STORM],
      t: 40.34,
      when: 'the storm beat ends'
    },
    {
      read: [
        ...HEADING,
        'Sensor height?',
        'Dike crest',
        'Datum',
        '?',
        'Every gauge waits on',
        'one number, the height of its sensor'
      ],
      t: 46.56,
      when: 'the survey beat ends'
    }
  ])('reads as the video does when $when', ({ read, t }) => {
    staging()
    const { scene, seek } = recorded()
    seek(t)
    expect(words(scene.svg).toSorted()).toStrictEqual(read.toSorted())
  })
})

describe('slide 2 of the 2.0 talk as its clock runs on', () => {
  test('floats the Machias head by the take while the sea runs by the clock', () => {
    staging()
    const scene = new Scene(document.createElement('div'), slide, { elapsed: () => 2.6 })
    onTestFinished(() => {
      scene.dispose()
    })
    const [first, second] = [42_000, 43_000].map(now => {
      scene.go(3, true, now)
      return {
        head: scene.svg.querySelector('.tk-head-lab')!.getAttribute('cy'),
        sea: scene.svg.querySelector('.tk-sea-far')!.getAttribute('d')
      }
    })
    expect(second!.head).toBe(first!.head)
    expect(second!.sea).not.toBe(first!.sea)
  })
})

describe('slide 2 of the 2.0 talk between its words', () => {
  test.for([0, 1, 2, 3, 4])('runs the sea by the recording at the take’s mark %i', mark => {
    const voice = RECORDING.voices![1]!
    const said = [voice[0]!, ...RECORDING.slides[1]!.slice(1), voice[1]!]
    expect(spoken([...TAKE.starts, TAKE.total][mark]!)).toBeCloseTo(said[mark]! - said[0]!, 2)
  })

  test.for([
    { masks: 0, t: TAKE.starts[3]!, when: 'before the survey’s arrow starts' },
    { masks: 1, t: CUE.crew + 0.45, when: 'while it draws' },
    { masks: 0, t: TAKE.total - 0.1, when: 'once it is drawn' }
  ])('masks an arrow only while its shaft is partly drawn, here $when', ({ masks, t }) => {
    staging()
    const { scene, seek } = recorded()
    seek(recording.starts[3]! + t - TAKE.starts[3]!)
    expect(scene.svg.querySelectorAll('[mask]')).toHaveLength(masks)
  })

  test('counts the lab’s places beside the price of each gauge', () => {
    staging()
    const { scene, seek } = recorded()
    seek(27)
    expect(words(scene.svg)).toContain('21 along the coast so far')
  })

  test('draws the same moment played through, stepped back to, or sought from nothing', () => {
    staging()
    const played = recorded()
    const moments = [0.6, 6, 14.9, 17.5, 23.5, 29, 39, 40.3, 42, 46.5]
    const through = moments.map(t => {
      played.seek(t)
      return written(played.scene.svg)
    })
    const back = moments.toReversed().map(t => {
      played.seek(t)
      return written(played.scene.svg)
    })
    const sought = moments.map(t => {
      const fresh = recorded()
      fresh.seek(t)
      return written(fresh.scene.svg)
    })
    expect(back.toReversed()).toStrictEqual(through)
    expect(sought).toStrictEqual(through)
    expect(broken(played.scene.svg)).toStrictEqual([])
  })
})
