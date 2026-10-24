import { describe, expect, it, vi } from 'vitest'

import * as sound from '../../../../../classroom/presentations/sound/sound.ts'

describe('the page’s sound', () => {
  it('plays nothing where the page can make no sound', () => {
    vi.stubGlobal('AudioContext', null)
    const voice = vi.fn<sound.Voice>()
    sound.join({ cues: {}, loudest: {}, transitions: { lone: voice } })
    expect(sound.play('lone')).toBeNull()
    expect(voice).not.toHaveBeenCalled()
  })

  it('plays nothing for a voice no talk has joined', () => {
    expect(sound.play('unheard')).toBeNull()
  })
})
