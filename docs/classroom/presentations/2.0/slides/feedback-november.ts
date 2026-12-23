/**
 * Slide 5's two cards for November, one for each way a survey was done: a
 * small drawing of its method, its gauges, and a rating stamped across its top
 * edge. On the last beat Stonington takes a bookmark and comes back, and the
 * rest of the slide steps back.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { monoWidth } from '../../stage/type.ts'
import { SAID } from './feedback-said.ts'
import { fx, rise } from './motion.ts'
import { EASE, run } from './timeline.ts'

/**
 * The cards' top, height, and width.
 */
const CARD = { height: 232, top: 604, width: 500 } as const

/**
 * The two cards: where each stands, how its survey was done, the stamp it
 * takes, the hue of its stamp, when each arrives and is stamped, and its
 * gauges.
 */
const CARDS = [
  {
    at: SAID.base,
    gauges: ['Apprenticeshop', 'Fort Popham'],
    hue: 'celadon',
    icon: 'base',
    method: 'Base station on a benchmark',
    stamp: 'TRUSTED',
    stamped: SAID.trust,
    x: 80
  },
  {
    at: SAID.rt,
    gauges: ['Rockland Public Landing', 'Stonington'],
    hue: 'apricot',
    icon: 'net',
    method: 'Real-time GPS network',
    stamp: 'TRUSTED LESS',
    stamped: SAID.less,
    x: 620
  }
] as const

const show = (part: SVGElement, p: number): void => part.setAttribute('opacity', fx(clamp(p)))
const draw = (part: SVGElement, p: number): void => {
  part.style.strokeDasharray = `${p.toFixed(4)} 2`
  part.setAttribute('opacity', p > 0.002 ? '1' : '0')
}

/**
 * The signal arcs over a method's drawing.
 */
const signal = (sc: Scene, parent: Element, y: number): SVGPathElement[] =>
  [0, 1].map(step =>
    sc.el(
      'path',
      {
        class: 'tk-fb-signal',
        d: `M${-12 - step * 9} ${y - step * 8}a${12 + step * 9} ${10 + step * 7} 0 0 1 ${24 + step * 18} 0`,
        opacity: 0
      },
      parent
    )
  )

/**
 * A method's small drawing: a base station on a benchmark, or a network of
 * receivers. Returns its signal arcs.
 */
function method(sc: Scene, kind: 'base' | 'net', parent: Element): SVGPathElement[] {
  if (kind === 'base') {
    sc.el('ellipse', { class: 'tk-fb-ink tk-fb-page', cx: 0, cy: 26, rx: 24, ry: 7 }, parent)
    sc.el('path', { class: 'tk-fb-ink tk-fb-thin', d: 'M-5 26l5-4 5 4' }, parent)
    sc.el('path', { class: 'tk-fb-ink', d: 'M0 -8L-18 24M0 -8L18 24M0 -8V20' }, parent)
    sc.el('path', { class: 'tk-fb-fill tk-fb-toronto', d: 'M-10 -8a10 8 0 0 1 20 0z' }, parent)
    return signal(sc, parent, -18)
  }
  sc.el('path', { class: 'tk-fb-ink tk-fb-dashed', d: 'M-26 24L0 -6L26 24M-26 24H26' }, parent)
  for (const x of [-26, 26]) sc.el('circle', { class: 'tk-fb-fill tk-fb-celadon', cx: x, cy: 24, r: 6 }, parent)
  sc.el('path', { class: 'tk-fb-ink', d: 'M0 -6V28' }, parent)
  sc.el('path', { class: 'tk-fb-fill tk-fb-toronto', d: 'M-9 -6a9 7 0 0 1 18 0z' }, parent)
  return signal(sc, parent, -16)
}

/**
 * A rating stamp: a double-ruled plate in the card's hue with its words.
 */
function stamp(sc: Scene, info: (typeof CARDS)[number], parent: Element) {
  const width = Math.round(monoWidth(info.stamp, 24, 0.1) + 56)
  const group = sc.g({ class: `tk-fb-${info.hue}`, opacity: 0 }, parent)
  const inner = sc.g({}, group)
  sc.el('rect', { class: 'tk-fb-stamp-outer', height: 54, rx: 6, width, x: 0, y: 0 }, inner)
  sc.el('rect', { class: 'tk-fb-stamp-inner', height: 44, rx: 3, width: width - 10, x: 5, y: 5 }, inner)
  sc.text(width / 2, 35.5, info.stamp, 'tk-fb-label tk-fb-stamp-words tk-mid', {}, inner)
  const burst = sc.el('path', { class: `tk-fb-burst tk-fb-${info.hue}`, opacity: 0 }, parent)
  return { burst, inner, stamped: group, width }
}

/**
 * One card: its plate, method, drawing, rule, gauges, and stamp.
 */
function card(sc: Scene, info: (typeof CARDS)[number]) {
  const group = sc.g()
  const dim = sc.g({}, group)
  const plate = sc.g({ opacity: 0 }, dim)
  sc.el(
    'rect',
    { class: 'tk-card tk-fb-plate', height: CARD.height, rx: 14, width: CARD.width, x: info.x, y: CARD.top },
    plate
  )
  const icon = sc.g({ opacity: 0, transform: `translate(${info.x + CARD.width - 66} ${CARD.top + 92})` }, dim)
  const arcs = method(sc, info.icon, icon)
  const name = sc.text(
    info.x + 24,
    CARD.top + 84,
    info.method,
    'tk-fb-name tk-fb-strong tk-is-ink',
    { opacity: 0 },
    dim
  )
  const rule = sc.el(
    'path',
    {
      class: 'tk-fb-rule',
      d: `M${info.x + 24} ${CARD.top + 108}H${info.x + CARD.width - 110}`,
      pathLength: 1,
      opacity: 0
    },
    dim
  )
  const gauges = info.gauges.map((words, index) => {
    const row = sc.g({ opacity: 0 }, index ? group : dim)
    sc.el('circle', { class: 'tk-gauge-target', cx: info.x + 33, cy: CARD.top + 146 + index * 46, r: 8 }, row)
    const text = sc.text(info.x + 54, CARD.top + 155 + index * 46, words, 'tk-fb-name tk-is-ink', {}, row)
    return { at: info.at + 0.3 + index * 0.38, row, text }
  })
  const marked = stamp(sc, info, group)
  return { ...marked, arcs, dim, gauges, group, icon, info, name, plate, rule }
}

type Card = ReturnType<typeof card>

/**
 * One card at `now`.
 */
function paint(now: number, one: Card): void {
  const { info } = one
  const arrive = run(now, info.at - 0.5, 0.7, EASE.spring)
  one.plate.setAttribute('transform', `translate(0 ${fx(18 * (1 - arrive))})`)
  show(one.plate, arrive * 2)
  rise(one.name, run(now, info.at - 0.2, 0.8, EASE.spring), 10)
  const drawn = run(now, info.at, 0.8, EASE.spring)
  one.icon.setAttribute('opacity', fx(clamp(drawn * 2)))
  one.icon.setAttribute('transform', `translate(${info.x + CARD.width - 66} ${fx(CARD.top + 92 + 10 * (1 - drawn))})`)
  draw(one.rule, run(now, info.at - 0.1, 0.7, EASE.inOut))
  one.arcs.forEach((arc, index) => {
    const on = now > info.at && now < info.stamped + 1 ? ((now - info.at) / 1.4 - index * 0.22 + 1) % 1 : 0
    arc.setAttribute('opacity', fx(on > 0 ? Math.sin(Math.PI * on) * 0.95 : 0))
  })
  for (const gauge of one.gauges) {
    const share = run(now, gauge.at, 0.8, EASE.spring)
    gauge.row.setAttribute('transform', `translate(${fx(-20 * (1 - share))} 0)`)
    show(gauge.row, share * 2)
  }
  const bx = info.x + CARD.width - 24 - one.width / 2
  const struck = run(now, info.stamped - 0.15, 0.52, EASE.out)
  one.stamped.setAttribute(
    'transform',
    `translate(${fx(bx)} ${CARD.top}) rotate(-4) scale(${lerp(1.6, 1, struck).toFixed(3)}) translate(${fx(-one.width / 2)} -27)`
  )
  show(one.stamped, struck * 1.6)
  const burst = clamp((now - info.stamped - 0.25) / 0.7)
  if (burst > 0 && burst < 1) {
    const near = one.width / 2 + 8 + 20 * EASE.out(burst)
    const far = near + 16 * (1 - burst)
    let d = ''
    for (let ray = 0; ray < 8; ray++) {
      const angle = ((ray + 0.5) * Math.PI) / 4
      const sx = Math.cos(angle)
      const sy = Math.sin(angle) * 0.38
      d += `M${fx(bx + sx * near)} ${fx(CARD.top + sy * near)}L${fx(bx + sx * far)} ${fx(CARD.top + sy * far)}`
    }
    one.burst.setAttribute('d', d)
  }
  one.burst.setAttribute('opacity', fx(burst > 0 && burst < 1 ? 1 - burst : 0))
}

/**
 * Builds the November cards over `page`, which they step back with the rest,
 * and returns the painter that draws them at `now`.
 */
export function november(sc: Scene, page: SVGGElement): (now: number) => void {
  const rated = sc.text(80, 566, 'RATED IN NOVEMBER', 'tk-fb-label tk-is-quiet', { opacity: 0 })
  const cards = CARDS.map(info => card(sc, info))
  const stonington = cards[1]!.gauges[1]!
  const mark = sc.el('path', { class: 'tk-fb-fill tk-fb-toronto', d: 'M0 0h24v36l-12-9-12 9z', opacity: 0 }, sc.g())
  const back = sc.text(0, CARD.top + 201, 'COMES BACK', 'tk-fb-label tk-is-ink', { opacity: 0 })
  let named = 0
  return now => {
    rise(rated, run(now, SAID.nov - 0.1, 0.7, EASE.spring), 8)
    for (const one of cards) paint(now, one)
    let end = cards[1]!.info.x + 54
    try {
      const width = named || stonington.text.getComputedTextLength()
      // A width read while a face loads is the fallback face's, so it is read again.
      if (document.fonts?.status !== 'loading') named = width
      end += width
    } catch {
      end += 200
    }
    const placed = run(now, SAID.lower, 0.8, EASE.spring)
    mark.setAttribute('transform', `translate(${fx(end + 16)} ${fx(CARD.top + 174 - 30 * (1 - placed))})`)
    show(mark, placed * 3)
    back.setAttribute('x', fx(end + 54))
    rise(back, run(now, SAID.back - 0.1, 0.7, EASE.spring), 8)
    const dim = fx(lerp(1, 0.4, run(now, SAID.back + 0.2, 0.8, EASE.inOut)))
    for (const part of [page, cards[0]!.group, cards[1]!.dim, cards[1]!.inner]) part.style.opacity = dim
  }
}
