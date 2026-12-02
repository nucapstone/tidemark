// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { nextTick }             from 'vue'

import { Fold } from '../../../../docs/.vitepress/lib/shared/reproduce/fold.ts'

/**
 * A fold of four steps opening on step 1, its headers on the page, each a
 * button whose position names its step.
 */
function folded(): Fold {
  const fold = new Fold(4, 1)
  document.body.replaceChildren()
  fold.heads.push(...Array.from({ length: 4 }, () => document.createElement('button')))
  document.body.append(...fold.heads)
  return fold
}

/**
 * The step whose header holds the focus.
 */
const focused = (fold: Fold): number => fold.heads.indexOf(document.activeElement as HTMLElement)

describe('the steps of the walkthrough', () => {
  it('opens on its first step, the one step it has drawn', () => {
    const fold = new Fold(4, 1)
    expect([fold.opens(1), fold.opens(0), [...fold.state.seen]]).toStrictEqual([true, false, [1]])
  })

  it('opens one step at a time, keeping each it has opened drawn, and closes the step open', () => {
    const fold = folded()
    fold.go(3)
    const opened = [fold.state.open, [...fold.state.seen]]
    fold.go(3)
    expect([opened, fold.state.open]).toStrictEqual([[3, [1, 3]], null])
  })

  it('moves the focus to a step it opens once drawn, only where asked', async () => {
    const fold = folded()
    fold.go(2)
    await nextTick()
    const unmoved = focused(fold)
    fold.go(0, true)
    await nextTick()
    expect([unmoved, focused(fold)]).toStrictEqual([-1, 0])
  })

  it.each([
    { at: 1, key: 'ArrowDown',  to: 2 },
    { at: 3, key: 'ArrowRight', to: 0 },
    { at: 0, key: 'ArrowUp',    to: 3 },
    { at: 2, key: 'ArrowLeft',  to: 1 },
    { at: 2, key: 'Home',       to: 0 },
    { at: 1, key: 'End',        to: 3 }
  ])('moves the focus from step $at to step $to on $key, '
   + 'taking the key from the browser', ({ at, key, to }) => {
    const fold  = folded()
    const event = new KeyboardEvent('keydown', { cancelable: true, key })
    fold.keyed(event, at)
    expect([focused(fold), event.defaultPrevented]).toStrictEqual([to, true])
  })

  it('leaves every other key to the browser', () => {
    const fold  = folded()
    const event = new KeyboardEvent('keydown', { cancelable: true, key: 'Enter' })
    fold.keyed(event, 1)
    expect([focused(fold), event.defaultPrevented]).toStrictEqual([-1, false])
  })
})
