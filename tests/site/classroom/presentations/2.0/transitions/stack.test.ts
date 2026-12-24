// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { BASE, BIG } from '../../../../../../docs/classroom/presentations/2.0/slides/next-data.ts'
import { interrupted, moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

test('reads every style of slide 11 before a mark of the stack joins the page', () => {
  expect(interrupted(11, 0.1)).toStrictEqual([0, true])
})

test('leaves slide 11 to stand alone in the first frame and draws the veil at the next', () => {
  const { paint, veil } = moving(11)
  const drawn = [0, 0].map(share => {
    paint(share)
    return veil.querySelectorAll('path[fill^="url"]').length
  })
  expect(drawn).toStrictEqual([0, 3])
})

describe('the heading rolling from slide 11 to slide 12', () => {
  test('rolls each line of the heading over in a window holding both lines whole', () => {
    const { incoming, outgoing, paint, veil } = moving(11)
    paint(0.72)
    const rolls = [...veil.querySelectorAll('g[clip-path^="url(#tkroll"]')]
    const titles = [outgoing, incoming].map(layer => layer.querySelector<SVGTextElement>('.tk-title')!)
    const boxes = titles.map(title => title.getBBox())
    const edges = veil.querySelectorAll('clipPath rect')[1]!
    const top = Number(edges.getAttribute('y'))
    const bottom = top + Number(edges.getAttribute('height'))
    expect([
      rolls.map(roll => [...roll.children].map(line => line.textContent)),
      Math.min(...boxes.map(({ y }) => y)) >= top,
      Math.max(...boxes.map(({ height, y }) => y + height)) <= bottom,
      titles.map(title => title.style.visibility)
    ]).toStrictEqual([
      [
        ['DISCUSSION', 'NEXT STEPS'],
        ['What didn’t work, and why', 'Where this goes next'],
        ['11', '12']
      ],
      true,
      true,
      ['hidden', 'hidden']
    ])
  })

  test.for([
    { at: 0.05, clipped: 0 },
    { at: 0.72, clipped: 3 },
    { at: 0.999, clipped: 0 }
  ])('clips $clipped lines of the heading at $at of the change', ({ at, clipped }) => {
    const { paint, veil } = moving(11)
    paint(at)
    expect(veil.querySelectorAll('g[clip-path^="url(#tkroll"]')).toHaveLength(clipped)
  })
})

describe('the columns of slide 11 stacking into slide 12’s bar', () => {
  test('draws each area the same whichever way the playhead reaches a moment', () => {
    const { paint, veil } = moving(11)
    // The veil is drawn from the change's second frame.
    paint(0)
    const drawn = () =>
      [...veil.querySelectorAll('path[fill-opacity]')].map(path =>
        ['d', 'fill-opacity', 'transform'].map(name => path.getAttribute(name))
      )
    const seen = [0, 0.5, 0.999, 0.5, 0, 0].map(t => {
      paint(t)
      return drawn()
    })
    expect([seen[3], seen[4], seen[5]]).toStrictEqual([seen[1], seen[0], seen[0]])
  })

  test('keeps slide 12’s own bar out of sight while the areas are still in flight', () => {
    const { incoming, paint } = moving(11)
    paint(0.3)
    const bar = incoming.querySelector<SVGElement>('path[fill*="mixed"]')!.parentElement!
    expect(bar.style.visibility).toBe('hidden')
  })

  test('lands the three shaded areas as the two-color bar, one on another', () => {
    const { paint, veil } = moving(11)
    paint(0.999)
    const shades = [...veil.querySelectorAll('path[fill^="url"]')]
    const paths = shades.map(shade => shade.getAttribute('d')!)
    expect([
      shades.map(shade => shade.getAttribute('fill-opacity')),
      paths[0]!.startsWith(`M${BIG.x} ${BASE}V`),
      paths.at(-1)!.includes(`Q${BIG.x} ${BASE - BIG.h} `),
      [...veil.querySelectorAll('linearGradient stop')].map(stop => stop.getAttribute('offset'))
    ]).toStrictEqual([['1', '1', '1'], true, true, ['0', '1']])
  })
})
