/**
 * The team's column on slide 1's banner, a portrait and a name for each
 * speaker, and the row the portraits glide into as the banner floats.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import authors from '../../../../.vitepress/lib/rendered/authors.json' with { type: 'json' }
import type { Scene } from '../../beats/scene.ts'
import { PORTRAITS, type Speaker } from '../../corner/portraits.ts'
import { opacityOf } from '../../stage/svg.ts'
import { put } from './motion.ts'
import { glide, since, spring } from './opening-motion.ts'
import { BANNER, rise } from './opening-parts.ts'
import { SAID } from './opening-said.ts'

/**
 * The team's column on the standing banner, and the row its portraits glide to
 * at the strip's right.
 */
const TEAM = { end: 1430, gap: 12, left: 1180, pitch: 46, portrait: 40 } as const
const COLUMN = (BANNER.top + BANNER.foot) / 2 - (17 + 16 + 3 * TEAM.portrait + 2 * (TEAM.pitch - TEAM.portrait)) / 2

/**
 * One speaker's portrait in a ring beside their name, inside a group that
 * places it and a body that brings it in.
 */
function byline(sc: Scene, name: string, parent: Element) {
  const [given, family] = name.split(' ') as [string, string]
  const speaker = given.toLowerCase() as Speaker
  const group = sc.g({}, parent)
  const body = sc.g({}, group)
  const R = TEAM.portrait / 2
  const clip = sc.id('face')
  sc.el('circle', { cx: R, cy: R, r: R }, sc.el('clipPath', { id: clip }, sc.defs))
  sc.el(
    'image',
    {
      'clip-path': `url(#${clip})`,
      height: TEAM.portrait,
      href: PORTRAITS[speaker],
      preserveAspectRatio: 'xMidYMid slice',
      width: TEAM.portrait
    },
    body
  )
  sc.el('circle', { class: 'tk-byline-ring', cx: R, cy: R, r: R }, body)
  const halo = speaker === 'emma' ? sc.el('circle', { class: 'tk-op-halo', cx: R, cy: R, r: 23.5 }, body) : null
  const words = sc.text(TEAM.portrait + 14, 30, '', 'tk-byline-name', {}, body)
  sc.el('tspan', { class: 'tk-given', text: given }, words)
  sc.el('tspan', { class: 'tk-family', dx: 9, text: family }, words)
  return { body, group, halo, speaker, words }
}

/**
 * The team's column, each speaker arriving on their name, and its portraits
 * gliding into a row as the banner floats, `f` of the way up.
 */
export function team(sc: Scene, parent: Element): (ms: number, f: number) => void {
  const cap = sc.g({}, parent)
  const rule = sc.el(
    'path',
    { class: 'tk-band-rule-up', d: `M${TEAM.left - 44} ${COLUMN}V${COLUMN + 33 + 2 * TEAM.pitch + TEAM.portrait}` },
    cap
  )
  const made = sc.text(TEAM.left, COLUMN + 17, 'MADE BY', 'tk-label tk-band-label', {}, cap)
  const faces = authors.map(author => byline(sc, author.name, parent))
  const pitch = TEAM.portrait + TEAM.gap
  const start = TEAM.end - faces.length * pitch + TEAM.gap
  const up = (BANNER.top + BANNER.float) / 2 - TEAM.portrait / 2

  return (ms, f) => {
    rule.style.opacity = opacityOf(glide(since(ms, SAID.tidemark * 1000 + 200, 700)))
    rise(made, ms, SAID.kaylee * 1000 - 300, 12)
    cap.style.opacity = opacityOf(1 - clamp(f * 2.5))
    faces.forEach(({ body, group, halo, speaker, words }, index) => {
      const from = SAID[speaker] * 1000
      const share = spring(ms - from, 0.2, 700)
      body.style.opacity = opacityOf(clamp(share))
      put(body, 'transform', `translate(${((1 - share) * 60).toFixed(1)} 0)`)
      if (halo) halo.style.opacity = opacityOf(glide(since(ms, from, 300)))
      // The names are gone before the portraits move, so none crosses another
      words.style.opacity = opacityOf(1 - clamp(f / 0.12))
      const g = glide(clamp(((f - 0.12) / 0.88) * 1.25 - index * 0.1))
      const x = lerp(TEAM.left, start + index * pitch, g)
      const y = lerp(COLUMN + 33 + index * TEAM.pitch, up, g)
      put(group, 'transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
    })
  }
}
