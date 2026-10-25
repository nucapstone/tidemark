/**
 * Slide 7, What the Data Told Us: each finding a card of its own with a small
 * drawing of what it says, in the order the speaker takes them. The cards fill
 * a grid of three by two, the first standing alone at the open and each of the
 * others sliding out from beneath it to its place on its beat. Every count and
 * date a card states is read from the station catalog and the pass schedule
 * where they carry it.
 */
import * as svg              from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { dot }               from '../../../../.vitepress/lib/shared/front/cycle/marks.ts'
import type { Scene, Slide } from '../../beats/scene.ts'
import * as gauges           from '../../stage/gauges.ts'
import * as schemas          from '../../stage/schemas.ts'
import * as site             from '../../stage/site.ts'
import { heading }           from '../../stage/type.ts'
import { cutOut }            from '../../transition/geometry.ts'

/**
 * One finding: the beat it arrives on, its title and its words, and the small
 * drawing of it, set in a 300 by 112 box at the card's top left in the card's
 * own units.
 */
interface Finding {
  beat  : number
  draw  : (sc: Scene, g: SVGGElement) => void
  rows  : readonly string[]
  title : string
}

/**
 * The day SWOT launched, as NASA's mission page gives it
 * (https://swot.jpl.nasa.gov/mission/overview/), which no table the project
 * writes carries.
 */
const LAUNCH = new Date('2022-12-16T00:00:00Z')
/**
 * Machias's sensors, raised about a meter between 2024-09-27 and 2024-10-02,
 * the radar's elevation going from 4.212 m to 5.261 m above NAVD 88 by the
 * installation history behind the Hohonu dashboard, and the readings the
 * ultrasonic sensor held at one value while flagged good, which the team found
 * reading the series and no table the project writes carries.
 */
const MACHIAS  = { raised: 5.261 - 4.212, stuck: '3,000+' } as const
const DATED    = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const WELLS    = gauges.BY_STATION.get('8419317')!
const BAR      = gauges.BY_STATION.get('NWLON_8413320')!
const KENNEBEC = {
  anchors : gauges.IN_GAP.filter(gauge => gauge.network === 'usgs').length,
  gap     : gauges.IN_GAP.length,
  usgs    : gauges.USGS.length
}
const retired = new Date(`${WELLS.retired}T00:00:00Z`)
/**
 * The findings, in the order the speaker takes them.
 */
const CARDS: readonly Finding[] = [
  {
    beat  : 0,
    rows  : ['The gauges publish a level,', 'not the distance d', 'we planned on.'],
    title : 'Levels, not distances',

    draw(sc, g) {
      sc.el('rect', { class: 'tk-arm', height: 10, rx: 5, width: 40, x: 18, y: 4 }, g)
      sc.el('path', { class: 'tk-sensor', d: 'M26 14h24l-5 18h-14Z' }, g)
      sc.el('path', { class: 'tk-mini-crossed', d: 'M38 36V92' }, g)
      sc.text(54, 70, 'd', 'tk-math tm-length-d tk-mini-faded', {}, g)
      sc.el('path', { class: 'tk-mini-level', d: 'M84 70C120 40 150 40 186 70S252 100 290 66' }, g)
      sc.text(290, 40, 'level', 'tk-label tk-end tk-is-water', {}, g)
    }
  },
  {
    beat  : 1,
    rows  : [`Retired ${WELLS.retired},`, 'before SWOT launched'],
    title : 'Wells',

    draw(sc, g) {
      sc.el('line', { class: 'tk-mini-axis', x1: 0, x2: 300, y1: 70, y2: 70 }, g)
      for (let month = 0; month <= 12; month++) sc.el('line', {
        class : 'tk-mini-axis',
        x1    : monthAt(month),
        x2    : monthAt(month),
        y1    : 66,
        y2    : 74
      }, g)
      const stopped = monthAt(monthsIn(retired))
      sc.el('line', { class: 'tk-mini-stop', x1: stopped, x2: stopped, y1: 30, y2: 70 }, g)
      svg.inserted(dot('retired', [stopped, 30], 7), g)
      sc.text(stopped + 4, 100, DATED.format(retired), 'tk-label tk-end', {}, g)
      const craft = site.craft(g, 0.36)
      craft.setAttribute('transform', `translate(${monthAt(monthsIn(LAUNCH))} 30)`)
      sc.text(300, 100, DATED.format(LAUNCH), 'tk-label tk-end text-apricot-text', {}, g)
      sc.text(0, 100, String(retired.getUTCFullYear()), 'tk-label', {}, g)
    }
  },
  {
    beat  : 2,
    rows  : [`${KENNEBEC.gap} gauges in the gap,`, `${KENNEBEC.anchors} of ${KENNEBEC.usgs} USGS anchors`],
    title : 'The Kennebec',

    draw(sc, g) {
      sc.el('path', { class: 'tk-mini-swath', d: 'M20 0L120 0L150 112L50 112Z' }, g)
      sc.el('path', { class: 'tk-mini-swath', d: 'M170 0L270 0L300 112L200 112Z' }, g)
      sc.el('path', { class: 'tk-mini-gap', d: 'M120 0L170 0L200 112L150 112Z' }, g)
      for (let k = 0; k < KENNEBEC.gap; k++) {
        svg.inserted(dot(k < KENNEBEC.anchors ? 'anchor' : 'target', [146 + k * 4.2, 14 + k * 14], 5), g)
      }
    }
  },
  {
    beat  : 3,
    rows  : ['Set aside at', 'Dr. Baranes’s word,', 'beside NOAA Portland'],
    title : 'GMRI Pier',

    draw(sc, g) {
      sc.el('line', { class: 'tk-piling', x1: 40, x2: 260, y1: 78, y2: 78 }, g)
      svg.inserted(dot('anchor', [86, 52], 10), g)
      sc.text(86, 106, 'Portland', 'tk-label tk-mid', {}, g)
      const aside = sc.g({ class: 'tk-mini-aside' }, g)
      svg.inserted(dot('target', [222, 52], 10), aside)
      sc.el('path', { class: 'tk-mini-cross', d: 'M206 36L238 68M238 36L206 68' }, aside)
      sc.text(222, 106, 'GMRI Pier', 'tk-label tk-mid', {}, aside)
    }
  },
  {
    beat  : 4,
    rows  : [
      `Published on ${BAR.datum},`,
      BAR.navd88_stnd_m === null ? 'no NAVD 88 tie yet' : 'a NAVD 88 tie'
    ],
    title : 'Bar Harbor',

    draw(sc, g) {
      sc.el('line', { class: 'tk-datum', x1: 0, x2: 230, y1: 36, y2: 36 }, g)
      sc.text(0, 24, 'NAVD 88', 'tk-label text-cashmere-text', {}, g)
      sc.el('line', { class: 'tk-mini-mllw', x1: 0, x2: 230, y1: 88, y2: 88 }, g)
      sc.text(0, 110, String(BAR.datum), 'tk-label tk-is-water', {}, g)
      sc.el('path', { class: 'tk-mini-tie', d: 'M262 40V84' }, g)
      sc.text(282, 72, '?', 'tk-title-s tk-mid tk-is-gold', {}, g)
    }
  },
  {
    beat  : 5,
    rows  : [
      `Sensors raised about ${MACHIAS.raised.toFixed(2)} m,`,
      `${MACHIAS.stuck} good-flagged`,
      'readings stuck'
    ],
    title : 'Machias',

    draw(sc, g) {
      sc.el('path', {
        class : 'tk-mini-level',
        d     : `M0 96${wave(0, 120, 92)}L132 30${wave(132, 200, 26)}L206 52H300`
      }, g)
      sc.el('path', { class: 'tk-mini-jump', d: 'M126 92V30' }, g)
      sc.text(118, 64, `${MACHIAS.raised.toFixed(2)} m`, 'tk-label tk-end text-apricot-text', {}, g)
      sc.el('line', { class: 'tk-mini-stuck', x1: 206, x2: 300, y1: 52, y2: 52 }, g)
      sc.text(300, 80, 'stuck', 'tk-label tk-end tk-is-gold', {}, g)
    }
  }
]

/**
 * Where `month` stands across Wells's card, from January at the left to the
 * next January at the right.
 */
const monthAt = (month: number): number => 10 + month * 280 / 12

/**
 * Where a date stands along a year's axis, in months from January.
 */
const monthsIn = (date: Date): number => date.getUTCMonth() + date.getUTCDate() / 31

/**
 * A swinging level from `from` to `to` across Machias's card about `y`, as
 * path data drawn on from a point already set.
 */
const wave = (from: number, to: number, y: number): string =>
  svg.range(from, to, 6).map(x => `L${x} ${(y + 6 * Math.sin(x / 9)).toFixed(1)}`).join('')

/**
 * Slide 7, What the Data Told Us, in six beats, one for each finding.
 */
export const FINDINGS: Slide = {
  beats : CARDS.map(finding => finding.title),
  cls   : 'tk-findings',
  name  : 'What the Data Told Us',

  draw(sc) {
    heading(sc, 'Early findings', 'What the data told us')
    const [w, h, gx, gy] = [368, 310, 22, 16]
    // The later cards wait under the first and slide out from beneath it, each seen through a frame with the
    // first card's place cut out of it, so the first stays on top while keeping its place among the cards.
    const [fx, fy] = [schemas.BOX.left, 218]
    const under    = svg.node('clipPath', { clipPathUnits: 'userSpaceOnUse', id: sc.id('under') }, sc.defs)
    svg.node('path', { 'clip-rule': 'evenodd', 'd': cutOut(fx, fy, w, h) }, under)
    CARDS.forEach((finding, index) => {
      const [x, y] = [fx + (index % 3) * (w + gx), fy + Math.floor(index / 3) * (h + gy)]
      const holder = index ? sc.g({ 'clip-path': `url(#${under.id})` }) : sc.svg
      const group  = sc.g({ class: 'tk-finding' }, holder)
      if (index) {
        group.style.setProperty('--tk-under-x', `${fx - x}px`)
        group.style.setProperty('--tk-under-y', `${fy - y}px`)
      }
      sc.el('rect', { class: 'tk-card', height: h, rx: schemas.CARD.r, width: w, x, y }, group)
      sc.text(x + 28, y + 48, finding.title, 'tk-label-ink', {}, group)
      const mini = sc.g({ class: 'tk-wipe', transform: `translate(${x + 36} ${y + 66}) scale(0.94)` }, group)
      finding.draw(sc, mini)
      sc.on(beat => mini.classList.toggle('on', beat >= finding.beat))
      sc.lines(x + 30, y + 214, finding.rows, 'tk-small', 32, group)
      sc.at(finding.beat, group, index ? 'unstack' : 'rise')
    })
  }
}
