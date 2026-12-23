// @vitest-environment happy-dom
import { node }                                 from '@tidemark/kit/drawing'
import { describe, expect, onTestFinished, vi } from 'vitest'

import { Corner, ENTRANCE }            from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { PORTRAITS }                   from '../../../../../docs/classroom/presentations/corner/portraits.ts'
import { after, holding }              from '../../../common/harness/mounting.ts'
import { voiced }                      from '../../../common/presentations/audio.ts'
import { BLUE, framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * A corner on a frame of its own on the page, its rings tinted the stage's
 * blue, taken down once the test ends.
 */
function cornered(): Corner {
  staging()
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ stroke: BLUE } as CSSStyleDeclaration)
  const corner = new Corner(framed())
  onTestFinished(() => { corner.dispose() })
  return corner
}

/**
 * How the corner's portrait and stamp stand: the portrait's opacity, the
 * stamp's, and the portrait shown.
 */
function posed(corner: Corner): (string | null)[] {
  const photo = corner.svg.querySelector('image')!
  return [
    (photo.parentNode as SVGGElement).style.opacity,
    corner.svg.querySelector<SVGGElement>('.tk-label')!.style.opacity,
    photo.getAttribute('href')
  ]
}

describe('the speaker’s corner at rest', () => {
  test('sets a speaker at rest, their portrait in the circle and their name on the stamp', () => {
    const corner = cornered()
    corner.set('kaylee')
    corner.set('kaylee')
    const named = corner.svg.querySelector('.tk-label text')!.textContent
    expect([named, posed(corner)[2], corner.showing]).toStrictEqual(['Kaylee', PORTRAITS.kaylee, true])
  })

  test('reads its voice every frame and prints the rings from it', async () => {
    const corner = cornered()
    const voice  = voiced(0.7)
    corner.voice = voice
    await after(1000)
    expect(voice.read).toHaveBeenCalledTimes(62)
  })

  test('sinks its portrait into a part, its rings stilled, and puts both back in their place', () => {
    const corner = cornered()
    const into   = node('g')
    const rings  = document.querySelector<HTMLElement>('.tk-rings')!
    const back   = corner.sink(into)
    const sunk   = [corner.svg.parentNode === into, rings.style.visibility]
    back()
    const home   = [corner.svg.parentNode === into, rings.style.visibility]
    corner.restyle()
    corner.dispose()
    expect([sunk, home, document.querySelector('.tk-rings')]).toStrictEqual([
      [true, 'hidden'], [false, ''], null
    ])
  })
})

describe('a speaker’s entrance', () => {
  test('brings a speaker in hidden, rings closing in as the portrait forms, at rest once landed', async () => {
    const corner = cornered()
    await after(100)
    corner.enter('emma', corner.clock + 2)
    const waiting = posed(corner)
    await after(1500)
    const forming = corner.showing
    await after(2000)
    const landed = [posed(corner), corner.showing]
    expect([waiting, forming, landed]).toStrictEqual([
      ['0.00', '0.00', PORTRAITS.emma], false, [['1.00', '1.00', PORTRAITS.emma], true]
    ])
  })

  test('takes the speaker standing there out first, then brings the next one in', async () => {
    const corner = cornered()
    corner.set('kaylee')
    await after(100)
    corner.enter('james', corner.clock + ENTRANCE.exit + ENTRANCE.lead, corner.clock)
    await after(250)
    const leaving = posed(corner)[2]
    await after(3000)
    const arrived = posed(corner)[2]
    expect([leaving, arrived]).toStrictEqual([PORTRAITS.kaylee, PORTRAITS.james])
  })

  test('sets a speaker at once while the site’s drawings hold, and ends an entrance at once when settled', async () => {
    await holding()
    const corner = cornered()
    corner.enter('james', corner.clock + 2)
    const held   = [corner.person, corner.showing]
    await holding(false)
    corner.enter('emma', corner.clock + 2)
    corner.settle()
    corner.settle()
    const settled = [posed(corner), corner.showing]
    expect([held, settled]).toStrictEqual([['james', true], [['1.00', '1.00', PORTRAITS.emma], true]])
  })
})

describe('a speaker’s stamp', () => {
  test('has its box read only once the stamp has to move', async () => {
    const corner = cornered()
    const boxes  = vi.spyOn(SVGGraphicsElement.prototype, 'getBBox')
    const label  = corner.svg.querySelector('.tk-label')
    const reads  = () => boxes.mock.contexts.filter(part => part === label).length
    corner.set('kaylee')
    await after(100)
    corner.enter('james', corner.clock + 1 + ENTRANCE.exit + ENTRANCE.lead, corner.clock + 1)
    const waiting = reads()
    await after(4000)
    expect([waiting, reads()]).toStrictEqual([0, 2])
  })
})
