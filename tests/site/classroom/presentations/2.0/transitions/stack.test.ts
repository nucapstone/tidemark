// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { BASE, BIG } from '../../../../../../docs/classroom/presentations/2.0/slides/next-data.ts'
import { interrupted, moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

test('reads every style of slide 11 before a mark of the stack joins the page', () => {
  expect(interrupted(11)).toStrictEqual([0, true])
})

describe('the columns of slide 11 stacking into slide 12’s bar', () => {
  test('rolls each line of the heading over in a window holding both lines whole', () => {
    const { incoming, outgoing, paint, veil } = moving(11)
    paint(0.999)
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
