// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Slide }      from '../../../../../classroom/presentations/beats/scene.ts'
import { Deck, type Talk } from '../../../../../classroom/presentations/deck/deck.ts'
import type { Take }       from '../../../../../classroom/presentations/transition/transition.ts'

const seen = vi.hoisted(() => ({ closing: 0, entered: [] as string[], opening: 0 }))

vi.mock('../../../../../classroom/presentations/corner/corner.ts', async original => ({
  ...await original<typeof import('../../../../../classroom/presentations/corner/corner.ts')>(),
  Corner: class {
    clock   = 0
    person  : string | null = null
    showing = false
    voice   = null
    dispose(): void {}
    enter(person: string): void {
      seen.entered.push(person)
      this.person  = person
      this.showing = true
    }
    restyle(): void {}
    set(person: string): void {
      this.person = person
    }
    settle(): void {}
  }
}))
vi.mock('../../../../../classroom/presentations/transition/transition.ts', () => ({ run: async () => {} }))

/**
 * A slide named `name` holding `count` beats, which draws nothing.
 */
const slide = (name: string, count: number): Slide => ({
  beats : Array.from({ length: count }, (_, beat) => `${name} ${beat}`),
  cls   : `tk-${name}`,
  draw  : () => {},
  name  : name
})

/**
 * A cue that counts each time it plays under `name` and stops at once.
 */
const cue = (name: 'closing' | 'opening') => ({
  play: (): (() => void) => {
    seen[name] += 1
    return () => {}
  },
  voice: name
})

const GAP: Take = { cue: 'gap', cueAt: 0, draw: () => () => {}, duration: 0, name: 'gap' }
const TALK: Talk = {
  closing : cue('closing'),
  gaps    : [GAP, GAP],
  opening : { ...cue('opening'), lead: 0 },
  slides  : ([['one', 2, 'kaylee'], ['two', 1, 'emma'], ['three', 2, 'kaylee']] as const)
    .map(([name, count, speaker]) => ({ slide: slide(name, count), speaker })),
  sounds  : { cues: {}, loudest: {}, transitions: {} }
}

let deck: Deck | null = null

/**
 * Starts the talk at the address `hash` names.
 */
function started(hash = ''): HTMLElement {
  location.hash = hash
  Object.assign(seen, { closing: 0, entered: [], opening: 0 })
  const host    = document.createElement('div')
  document.body.append(host)
  deck = new Deck(host, TALK)
  return host
}

/**
 * Presses `key`, then the name of the slide on the stage once every motion it
 * starts has settled.
 */
async function pressed(host: HTMLElement, key: string): Promise<string | null | undefined> {
  document.dispatchEvent(new KeyboardEvent('keydown', { key }))
  await vi.waitFor(() => expect(host.querySelectorAll('.tk-layer')).toHaveLength(1))
  return host.querySelector('.tk-layer svg')?.getAttribute('aria-label')
}

afterEach(() => {
  deck?.close()
  deck = null
})

describe('the step-through', () => {
  it('opens on the first press, its first speaker entering, and brings each speaker in once', async () => {
    const host  = started()
    const shown = [
      await pressed(host, 'ArrowRight'), await pressed(host, 'ArrowRight'), await pressed(host, 'Enter'),
      await pressed(host, ' '), await pressed(host, 'PageDown')
    ]
    expect(shown).toStrictEqual(['one', 'one', 'two', 'three', 'three'])
    expect([seen.opening, seen.entered]).toStrictEqual([1, ['kaylee', 'emma']])
  })

  it('steps back with Backspace and holds at the first beat', async () => {
    const host = started('#2')
    const back = [
      await pressed(host, 'Backspace'), await pressed(host, 'Backspace'), await pressed(host, 'Backspace')
    ]
    expect(back).toStrictEqual(['one', 'one', 'one'])
  })

  it('plays the closing cue once past the last beat and steps no further', async () => {
    const host = started('#3.2')
    const shown = [await pressed(host, 'ArrowRight'), await pressed(host, 'ArrowRight')]
    expect([shown, seen.closing]).toStrictEqual([['three', 'three'], 1])
  })
})
