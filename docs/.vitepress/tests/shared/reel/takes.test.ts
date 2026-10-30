import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { PAINTS }                   from '../../../lib/shared/drawing/paint.ts'
import { PALETTE }                  from '../../../lib/shared/identity/palette.ts'
import { Reel }                     from '../../../lib/shared/reel/reel.ts'
import { REELING }                  from '../../../lib/shared/reel/schemas.ts'
import { README, TAKES, named }     from '../../../lib/shared/reel/takes.ts'
import { framesOf }                 from '../../common/reel/frames.ts'
import { colorAt, timing, widthOf } from '../../common/reel/gif.ts'
import * as pages                   from '../../common/site/pages.ts'

describe('finding a take', () => {
  it('finds the README’s own take where none is named', () => {
    expect(named()).toBe(TAKES[README])
  })

  it.each(Object.keys(TAKES))('finds the take named %s', name => {
    expect(named(name)).toBe(TAKES[name as keyof typeof TAKES])
  })

  it.each(['', 'constructor', 'sources'])('refuses %j, naming every take there is', name => {
    expect(() => named(name)).toThrow(`no take is named ${name}, only ${Object.keys(TAKES).join(', ')}`)
  })
})

describe.each(Object.entries(TAKES))('the %s take', (name, take) => {
  const frames = framesOf(name as keyof typeof TAKES)

  it('draws every frame in one box the reel’s width across, whole pixels down', () => {
    const boxes = new Set(frames.map(({ box }) => box.join(' ')))
    expect([...boxes]).toStrictEqual([`0 0 ${REELING.width} ${Math.round(frames[0]!.box[3])}`])
  })

  it('says what it shows on every frame, for a reader who hears it', () => {
    expect(new Set(frames.map(({ label }) => label))).toStrictEqual(new Set([take.said]))
  })
})

describe('the README’s reel', () => {
  const gif = fs.readFileSync(Reel.of(named(), import.meta.url).file)

  it('opens the README beneath its first words, saying what the take shows for a reader who hears it', () => {
    const [heading, opening, reel] = pages.README.split(/^---$/mu)[1]!.trim().split('\n\n')
    expect([heading, opening!.startsWith('***Tidemark***'), reel])
      .toStrictEqual(['## 🌊 About', true, `![${named().said}](../${REELING.file})`])
  })

  it('plays one loop of the README’s take for good, within its budget and the column’s width', async () => {
    const { delay, loop } = await timing(gif)
    const width           = await widthOf(gif)
    expect([delay.reduce((sum, one) => sum + one), loop, width, gif.length < REELING.budget])
      .toStrictEqual([framesOf(README).length * REELING.delay, 0, REELING.width, true])
  })

  it('lays every frame on the dark scheme’s ground, as the site’s dark pages do', async () => {
    expect(await colorAt(gif, [4, framesOf(README)[0]!.box[3] - 4])).toBe(PALETTE[PAINTS.dark.ground])
  })
})
