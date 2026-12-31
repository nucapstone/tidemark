import { mount } from '@vue/test-utils'

import { type Laid, STEPS } from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import { AnalysisGraph } from '../../../../docs/.vitepress/theme/components/analysis/graph.tsx'

export const LEAF = STEPS.find(step => step.reads.length > 0)!.name
export const ROOT = STEPS.find(step => step.reads.length === 0)!.name

/**
 * The top a step's box stands at on the drawing a mounted graph holds.
 */
export const topOf = (drawn: ReturnType<typeof mount>, name: string): number =>
  Number(drawn.find(`[data-step="${name}"] .tr-dag-box`).attributes('y'))

/**
 * The controls in a mounted graph's lower left whose words open on `words`.
 */
export const controls = (drawn: ReturnType<typeof mount>, words: string): ReturnType<typeof drawn.findAll> =>
  drawn.findAll('button').filter(button => button.text().startsWith(words))

/**
 * Whether a mounted graph stands expanded over the window.
 */
export const expanded = (drawn: ReturnType<typeof mount>): boolean => drawn.classes().includes('fixed')

/**
 * The summary lines a step's box draws, read off a mounted graph.
 */
export const told = (drawn: ReturnType<typeof mount>, name: string): string =>
  drawn
    .find(`[data-step="${name}"]`)
    .findAll('.tr-dag-says')
    .map(line => line.text())
    .join(' ')

/**
 * A graph mounted and expanded over the window, where each step carries the
 * control that opens it.
 */
export async function opening(): Promise<ReturnType<typeof mount>> {
  const drawn = mount(AnalysisGraph, { attachTo: document.body })
  await controls(drawn, 'Expand')[0]!.trigger('click')
  return drawn
}

/**
 * The first step `plan` lays between two others in its column, so a move up
 * or down that column has room either way.
 */
export function between(plan: Laid): string {
  return plan.steps.find(({ name }) => {
    const { x, y } = plan.at.get(name)!
    const column = [...plan.at.values()].filter(seat => seat.x === x)
    return column.some(seat => seat.y < y) && column.some(seat => seat.y > y)
  })!.name
}
