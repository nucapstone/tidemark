// @vitest-environment happy-dom
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

import * as loop from '../../../../../docs/classroom/presentations/beats/loop.ts'
import type { Slide } from '../../../../../docs/classroom/presentations/beats/scene.ts'
import { Deck } from '../../../../../docs/classroom/presentations/deck/deck.ts'
import type { Talk } from '../../../../../docs/classroom/presentations/deck/talk.ts'
import * as sound from '../../../../../docs/classroom/presentations/sound/sound.ts'
import { run, type Take } from '../../../../../docs/classroom/presentations/transition/transition.ts'
import { holding } from '../../../common/harness/mounting.ts'
import { test } from '../../../common/presentations/audio.ts'

const unseen = vi.hoisted(() => () => ({
  closing: 0,
  entered: [] as string[],
  opening: 0,
  restyled: 0,
  voice: null as unknown
}))
const seen = vi.hoisted(() => unseen())

vi.mock('../../../../../docs/classroom/presentations/corner/corner.ts', async original => ({
  ...(await original<typeof import('../../../../../docs/classroom/presentations/corner/corner.ts')>()),
  Corner: class {
    clock = 0
    person: string | null = null
    showing = false
    dispose(): void {}
    enter(person: string): void {
      seen.entered.push(person)
      this.person = person
      this.showing = true
    }
    restyle(): void {
      seen.restyled += 1
    }
    set(person: string): void {
      this.person = person
    }
    settle(): void {}
    get voice(): unknown {
      return seen.voice
    }
    set voice(heard: unknown) {
      seen.voice = heard
    }
  }
}))
vi.mock('../../../../../docs/classroom/presentations/transition/transition.ts', () => ({
  run: vi.fn<typeof run>(async () => {})
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('../../../../../docs/classroom/presentations/corner/corner.ts')
  vi.doUnmock('../../../../../docs/classroom/presentations/transition/transition.ts')
})

/** A blank slide with `count` beats. */
const slide = (name: string, count: number): Slide => ({
  beats: Array.from({ length: count }, (_, beat) => `${name} ${beat}`),
  cls: `tk-${name}`,
  draw: () => {},
  name
})

/** Count each opening or closing cue and stop it immediately. */
const cue = (name: 'closing' | 'opening') => ({
  play: (): (() => void) => {
    seen[name] += 1
    return () => {}
  },
  voice: name
})

const GAP: Take = { cue: 'gap', cueAt: 0, draw: () => () => {}, duration: 0, name: 'gap' }
const TALK: Talk = {
  closing: cue('closing'),
  gaps: [GAP, GAP],
  opening: { ...cue('opening'), lead: 0 },
  slides: [
    { slide: slide('one', 2), speaker: 'kaylee' },
    { slide: slide('two', 1), speaker: 'emma' },
    { slide: slide('three', 2), speaker: 'kaylee' }
  ],
  sounds: { cues: {}, loudest: {}, transitions: {} }
}

let deck: Deck | null = null

/**
 * The name of the slide on the stage `host` holds.
 */
const onStage = (host: HTMLElement): string | null | undefined =>
  host.querySelector('.tk-layer svg')?.getAttribute('aria-label')

/**
 * Starts the talk at the address `hash` names, once the page has heard of the
 * change through the `hashchange` happy-dom sends, so the deck never hears of
 * it late.
 */
async function started(hash = '', talk: Talk = TALK): Promise<HTMLElement> {
  if (location.hash !== hash) {
    const heard = new Promise<void>(resolve => {
      window.addEventListener('hashchange', () => resolve(), { once: true })
    })
    location.hash = hash
    await heard
  }
  Object.assign(seen, unseen())
  const host = document.createElement('div')
  document.body.append(host)
  deck = new Deck(host, talk)
  return host
}

/**
 * Presses `key` with the modifiers `held`.
 */
const press = (key: string, held: KeyboardEventInit = {}): boolean =>
  document.dispatchEvent(new KeyboardEvent('keydown', { ...held, key }))

/**
 * Presses `key` with the modifiers `held`, then the name of the slide on the
 * stage once every motion it starts has settled.
 */
async function pressed(host: HTMLElement, key: string, held: KeyboardEventInit = {}) {
  press(key, held)
  await expect.poll(() => host.querySelectorAll('.tk-layer').length).toBe(1)
  return onStage(host)
}

afterEach(() => {
  deck?.close()
  deck = null
})

describe('the step-through', () => {
  it('opens on the first press, its first speaker entering, and brings each speaker in once', async () => {
    const host = await started()
    const shown = [
      await pressed(host, 'ArrowRight'),
      await pressed(host, 'ArrowRight'),
      await pressed(host, 'Enter'),
      await pressed(host, ' '),
      await pressed(host, 'PageDown')
    ]
    expect(shown).toStrictEqual(['one', 'one', 'two', 'three', 'three'])
    expect([seen.opening, seen.entered]).toStrictEqual([1, ['kaylee', 'emma']])
  })

  it('steps back with Backspace and holds at the first beat', async () => {
    const host = await started('#2')
    const back = [await pressed(host, 'Backspace'), await pressed(host, 'Backspace'), await pressed(host, 'Backspace')]
    expect(back).toStrictEqual(['one', 'one', 'one'])
  })

  it('plays the closing cue once past the last beat and steps no further', async () => {
    const host = await started('#3.2')
    const shown = [await pressed(host, 'ArrowRight'), await pressed(host, 'ArrowRight')]
    expect([shown, seen.closing]).toStrictEqual([['three', 'three'], 1])
  })

  it.each([
    ['PageUp', '#2', 'one'],
    ['Home', '#3', 'one'],
    ['End', '#1', 'three']
  ])('takes %s from %s to slide %s', async (key, hash, name) => {
    expect(await pressed(await started(hash), key)).toBe(name)
  })

  it('leaves a press held with a modifier to the browser', async () => {
    expect(await pressed(await started('#1.2'), 'ArrowRight', { metaKey: true })).toBe('one')
  })

  it('steps on with a click on the stage', async () => {
    const host = await started('#1.2')
    host.click()
    await expect.poll(() => onStage(host)).toBe('two')
  })
})

describe('the step-through’s page', () => {
  it('takes D for the scheme and F for the screen, and leaves a key it has no step for alone', async () => {
    const host = await started('#1.2')
    const steps = [await pressed(host, 'd'), await pressed(host, 'f'), await pressed(host, 'x')]
    const dark = document.documentElement.classList.contains('dark')
    document.documentElement.classList.remove('dark')
    expect([steps, dark, seen.restyled]).toStrictEqual([['one', 'one', 'one'], true, 1])
  })

  it('follows the address as it changes, and closes as the page goes', async () => {
    const host = await started('#1.1')
    location.hash = '#3.1'
    await expect.poll(() => onStage(host)).toBe('three')
    window.dispatchEvent(new Event('pagehide'))
    expect(host.children).toHaveLength(0)
    deck = null
  })

  it('brings in no speaker the address set in the corner', async () => {
    const host = await started('#1.2')
    await pressed(host, 'ArrowRight')
    await pressed(host, 'ArrowRight')
    expect(seen.entered).toStrictEqual(['emma'])
  })
})

describe('the step-through’s motion and sound', () => {
  it('opens with no lead while the site’s drawings hold, the first speaker in at once', async () => {
    await holding()
    const host = await started()
    await pressed(host, 'ArrowRight')
    await holding(false)
    expect(seen.entered).toStrictEqual(['kaylee'])
  })

  it('holds a press forward while a transition runs, and takes it once the next slide stands', async () => {
    const { promise, resolve: carried } = Promise.withResolvers<void>()
    vi.mocked(run).mockImplementationOnce(() => promise)
    const host = await started('#1.2')
    press('ArrowRight')
    press('ArrowRight')
    press('ArrowLeft')
    carried()
    await expect.poll(() => onStage(host)).toBe('three')
  })

  it('takes down the slide a transition brings in once the talk closes while it runs', async () => {
    const { promise, resolve: carried } = Promise.withResolvers<void>()
    vi.mocked(run).mockImplementationOnce(() => promise)
    const host = await started('#1.2')
    press('ArrowRight')
    const incoming = host.querySelectorAll('.tk-layer svg')[1]!
    deck!.close()
    deck = null
    carried()
    await expect.poll(() => incoming.parentNode).toBeNull()
    expect(host.children).toHaveLength(0)
  })

  test('opens the page’s sound and the viewer’s microphone inside the first press, the corner reading its voice', async () => {
    const host = await started('#1.1')
    host.click()
    await expect.poll(() => seen.voice).not.toBeNull()
    host.click()
    deck?.close()
    deck = null
    await sound.close()
    expect(seen.voice).toHaveProperty('heard', false)
  })
})

describe('navigation during a transition', () => {
  it('queues presses across two transitions and takes the last beat just once', async () => {
    const second = Promise.withResolvers<void>()
    vi.mocked(run)
      .mockImplementationOnce(async () => {})
      .mockImplementationOnce(() => {
        // A press retried before this transition ends can spin forever. Seek to its target to break the loop.
        vi.spyOn(sound, 'ready').mockImplementation(() => {
          history.replaceState(null, '', '#3.2')
          window.dispatchEvent(new Event('hashchange'))
          return null
        })
        return second.promise
      })
    const host = await started('#1.2')
    host.click()
    press('ArrowRight')
    host.click()
    await expect.poll(() => onStage(host)).toBe('two')
    second.resolve()
    await expect.poll(() => onStage(host)).toBe('three')
    expect(sound.ready).not.toHaveBeenCalled()
    vi.mocked(sound.ready).mockRestore()
    expect(seen.closing).toBe(0)
    host.click()
    expect(seen.closing).toBe(1)
  })

  it('seeks immediately and discards both the unfinished transition and its queued press', async () => {
    const { promise, resolve: carried } = Promise.withResolvers<void>()
    vi.mocked(run).mockImplementationOnce(() => promise)
    const host = await started('#1.2')
    host.click()
    host.click()
    location.hash = '#3.1'
    await expect.poll(() => onStage(host)).toBe('three')
    carried()
    await promise
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
    expect([onStage(host), seen.entered]).toStrictEqual(['three', []])
    host.click()
    expect(seen.closing).toBe(0)
    host.click()
    expect(seen.closing).toBe(1)
  })
})

/** A slide whose one part waits for its first beat. */
const waiting = (name: string): Slide => ({
  ...slide(name, 2),
  draw: sc => {
    sc.at(0, sc.el('rect', { id: name }))
  }
})

const HOLDING: Talk = {
  ...TALK,
  gaps: [GAP],
  holds: true,
  slides: [
    { slide: waiting('one'), speaker: 'kaylee' },
    { slide: waiting('two'), speaker: 'emma' }
  ]
}

/** Whether the part of slide `name` has begun its beat. */
const begun = (host: HTMLElement, name: string): boolean => host.querySelector(`#${name}`)!.classList.contains('on')

describe('a talk that holds its slides', () => {
  it('holds the next slide on its first frame until the transition ends, then plays its first beat', async () => {
    let carried = (): void => {}
    vi.mocked(run).mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          carried = resolve
        })
    )
    const host = await started('#1.2', HOLDING)
    press('ArrowRight')
    expect(begun(host, 'two')).toBe(false)
    carried()
    await expect.poll(() => begun(host, 'two')).toBe(true)
  })

  it.each([
    ['#1.1', 'one'],
    ['#2.1', 'two']
  ])('shows the slide %s jumps to complete', async (hash, name) => {
    expect(begun(await started(hash, HOLDING), name)).toBe(true)
  })

  it('shows the slide complete on going back to it', async () => {
    const host = await started('#2.1', HOLDING)
    await pressed(host, 'ArrowLeft')
    expect(begun(host, 'one')).toBe(true)
  })

  it('holds the first slide through the opening and plays its first beat after it', async () => {
    const host = await started('', { ...HOLDING, opening: { ...TALK.opening, reveal: 60 } })
    press('ArrowRight')
    expect(begun(host, 'one')).toBe(false)
    await expect.poll(() => begun(host, 'one')).toBe(true)
  })

  it('plays no beat for a viewer who asks for reduced motion', async () => {
    vi.spyOn(loop, 'paused').mockReturnValue(true)
    const host = await started('#1.2', HOLDING)
    vi.mocked(run).mockImplementationOnce(() => new Promise<void>(() => {}))
    press('ArrowRight')
    expect(begun(host, 'two')).toBe(true)
  })

  it.each([
    ['on its first frame', '', false, false],
    ['whole for a link into a later beat', '#1.2', false, true],
    ['whole for a viewer who asks for reduced motion', '', true, true]
  ])('opens with the first slide %s, before any press', async (_, hash, still, whole) => {
    vi.spyOn(loop, 'paused').mockReturnValue(still)
    expect(begun(await started(hash, HOLDING), 'one')).toBe(whole)
  })
})
