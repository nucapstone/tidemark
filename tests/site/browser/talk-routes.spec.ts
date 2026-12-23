import { mkdirSync } from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'
import { describe, type ExpectStatic } from 'vitest'

import { SLIDES } from '../../../docs/classroom/presentations/2.0/talk/slides.ts'
import * as paths from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { test } from '../common/browser/fixtures.ts'
import { stageRecording } from '../common/browser/talk-master.ts'
import * as routes from '../common/browser/talk-routes.ts'

const AVAILABLE = stageRecording()
/** Where the two pictures of a mismatch are left. */
const MISMATCHES = path.join(paths.repoRoot(import.meta.url), '.cache/talk-routes')
if (!AVAILABLE) {
  console.warn(
    `${process.env.GITHUB_ACTIONS ? '::warning title=Talk routes untested::' : ''}Skipping the comparison of the talk’s slides by route. Set TIDEMARK_TALK_MASTER to the pinned master.`
  )
}

/** Holds a route's picture of a beat to the one playback drew, keeping both where they differ. */
async function same(expect: ExpectStatic, name: string, played: routes.Picture, other: routes.Picture): Promise<void> {
  const difference = routes.strayed(played, other)
  if (difference) {
    mkdirSync(MISMATCHES, { recursive: true })
    await Promise.all(
      Object.entries({ other, played }).map(([side, { data, info }]) =>
        sharp(data, { raw: info })
          .png()
          .toFile(path.join(MISMATCHES, `${name}-${side}.png`))
      )
    )
  }
  expect.soft(difference, name).toBe('')
}

const EACH = SLIDES.map(({ slide }, index) => ({ name: slide.name, number: index + 1 }))

describe.skipIf(!AVAILABLE)('a slide of the talk, however it is reached', () => {
  // With motion reduced every part stands whole, so all three routes draw one picture.
  test.concurrent.for(EACH)(
    'shows slide $number the same by playing, by stepping, and by its address',
    { timeout: 180_000 },
    async ({ number }, { expect, page }) => {
      const played = await routes.byPlaying(page, number - 1, false)
      const against = (route: string, beat: number, other: routes.Picture) =>
        same(expect, `slide ${number} beat ${beat + 1} still by ${route}`, played[beat]!.pixels, other)
      await routes.inTurn(played, async beat => {
        await routes.addressed(page, beat, false)
        await against('address', beat.beat, await routes.picture(page))
      })
      await routes.byStepping(page, number - 1, async beat => {
        await against('stepping', beat.beat, await routes.picture(page))
      })
    }
  )

  // The differences allowed stay narrower than the smallest faults a route could bring.
  test.for([
    { change: 'visibility: hidden', fault: 'the ring about the gauge gone', part: '.tk-rs-ring' },
    { change: 'visibility: hidden', fault: 'the ring about the speaker gone', part: '.tk-corner .tk-rim' },
    { change: 'translate: 3px', fault: 'the speaker’s layer 3 px aside', part: '.tk-corner' }
  ])('tells slide 7 with $fault from the slide whole', async ({ change, part }, { expect, page }) => {
    await routes.addressed(page, routes.beatsOf(6)[0]!, false)
    const whole = await routes.picture(page)
    expect(routes.strayed(whole, await routes.picture(page))).toBe('')
    await page.locator(`.tm-talk-frame ${part}`).evaluate((element, style) => {
      element.style.cssText += `;${style}`
    }, change)
    expect(routes.strayed(whole, await routes.picture(page))).not.toBe('')
  })

  // A step shows its beat at rest, so only playing and the address share a moving picture.
  test.concurrent.for(EACH)(
    'shows slide $number the same by playing and by its address while it moves',
    { timeout: 180_000 },
    async ({ number }, { expect, page, scheme }) => {
      await page.emulateMedia(scheme, 'no-preference')
      await routes.inTurn(await routes.byPlaying(page, number - 1, true), async beat => {
        await routes.addressed(page, beat, true)
        const name = `slide ${number} beat ${beat.beat + 1} moving by address`
        await same(expect, name, beat.pixels, await routes.picture(page))
      })
    }
  )
})
