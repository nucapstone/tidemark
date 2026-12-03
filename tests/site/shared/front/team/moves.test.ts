import { describe, expect, it } from 'vitest'

import * as moves from '../../../../../docs/.vitepress/lib/shared/front/team/moves.ts'

/**
 * A wait of a deal and a swap, as a coin swapping in second from the badge
 * waits.
 */
const WAITS = { deal: 1, swap: 1 }

/**
 * Every custom property `written` reads.
 */
const read = (written: string): string[] => [...written.matchAll(/var\((--[\w-]+)\)/gu)].map(([, name]) => name!)

describe('how each part of the team section moves', () => {
  it('reads every duration, curve, and delay from the site’s declared times, glide, and pauses', () => {
    const written = [...moves.legged(WAITS, true), ...moves.turning(true, true).map(one => one.transition)]
    expect(new Set(written.flatMap(read).filter(name => !/^--tm-(?:glide|pause-\w+|time-\w+)$/u.test(name))))
      .toStrictEqual(new Set())
  })

  it('carries a long move in three legs, each setting off a beat after the one holding it', () => {
    expect(moves.legged(WAITS, true)).toStrictEqual([
      moves.transition(['translate', 'zoom', WAITS]),
      moves.transition(['translate', 'zoom', { ...WAITS, beat: 1 }]),
      moves.transition(['translate', 'zoom', { ...WAITS, beat: 2 }], ['scale', 'zoom', WAITS])
    ])
  })

  it('sets every leg, deal, and swap off at once for a reader who prefers reduced motion', () => {
    const written = [...moves.legged(WAITS, false), ...moves.turning(true, false).map(one => one.transition)]
    expect(written.flatMap(read).filter(name => name.startsWith('--tm-pause-'))).toStrictEqual([])
  })

  it('writes a wait of one pause as the pause itself and of more as a multiple, in the order they are declared', () => {
    expect(moves.transition(['fill', 'hover', { deal: 1.5, beat: 1 }]))
      .toBe('fill var(--tm-time-hover) var(--tm-glide) calc(var(--tm-pause-beat) + 1.5 * var(--tm-pause-deal))')
  })
})

describe('a teammate’s coin turning over', () => {
  it('lifts the coin held and turns it and its inner part a quarter turn each, the inner a beat later', () => {
    const [flip, turn] = moves.turning(true, true)
    expect([flip.rotate, flip.scale, turn.rotate]).toStrictEqual(['y 90deg', 'var(--tm-lifted)', 'y 90deg'])
    expect([read(flip.transition), read(turn.transition)]).toStrictEqual([
      ['--tm-time-zoom', '--tm-glide', '--tm-time-settle', '--tm-glide'],
      ['--tm-time-zoom', '--tm-glide', '--tm-pause-beat', '--tm-time-settle', '--tm-glide', '--tm-pause-beat']
    ])
  })

  it('stands a coin no one holds face up at its own size', () => {
    expect(moves.turning(false, true).map(one => [one.rotate, one.scale])).toStrictEqual([
      [undefined, undefined], [undefined, undefined]
    ])
  })
})
