import { withBase }                            from 'vitepress'
import { type VNode, defineAsyncComponent, h } from 'vue'

import { besides }      from '../../../lib/config/sources.ts'
import type { Opening } from '../../../lib/shared/site/content-schemas.ts'
import { anchors }      from '../network/anchors.ts'
import { CoastMap }     from '../gauges/map/coast-map.ts'
import * as loaded      from './loaded.ts'
import { inputs }       from '../front/inputs/inputs.ts'
import { Team }         from '../front/team/team.ts'
import * as ways        from '../network/ways.ts'

/**
 * Where a drawing is drawn, meaning the page it closes, what it is of where
 * one drawing stands in several sections, and the words of the section it
 * wraps, each absent where it has none.
 */
export interface Placed {
  at?    : string
  of?    : string
  words? : () => VNode[]
}

/**
 * The calendar of a gauge's looks, loaded only on the schedule page, since it
 * carries the pass schedule the page draws from.
 */
const Calendar = defineAsyncComponent(async () => (await import('../schedule/calendar/calendar.ts')).Calendar)
/**
 * The Station Catalog's figure, loaded only on the page that carries it, since
 * it draws the coast and reads every column the catalog writes.
 */
const StationCatalog = defineAsyncComponent(async () =>
  (await import('../catalog/catalog.ts')).StationCatalog)
/**
 * The figure of a fresh clone, loaded only on the Data overview, since
 * it draws each instrument and wires every kind of data to its services.
 */
const FreshClone = defineAsyncComponent(async () => (await import('../data/clone.ts')).FreshClone)
/**
 * The command panel, loaded only on the page that carries it, since it reads
 * every subcommand the command reference holds.
 */
const CommandLine = defineAsyncComponent(async () => (await import('../command/line/line.ts')).CommandLine)
/**
 * The marks' widget, loaded only on the identity page, since it carries each
 * mark's file inline.
 */
const Emblems = defineAsyncComponent(async () => (await import('../identity/emblems/emblems.ts')).Emblems)
/**
 * The faces' widget, loaded only on the identity page, as every widget of that
 * page is.
 */
const Faces   = defineAsyncComponent(async () => (await import('../identity/faces/faces.ts')).Faces)
/**
 * The fetch's lanes, loaded only on the series page, the one page that sets
 * them.
 */
const FetchLanes = defineAsyncComponent(async () => (await import('../gauges/lanes/lanes.ts')).FetchLanes)
/**
 * The key of the columns the tables join on, loaded only on the Data
 * overview, the one page that sets it.
 */
const DataKey = defineAsyncComponent(async () => (await import('../tables/keyed.ts')).DataKey)
/**
 * The plate opening the section that sets out one table, loaded only on the
 * pages that set out the tables.
 */
const TablePlate = defineAsyncComponent(async () => (await import('../tables/plate.ts')).TablePlate)
/**
 * The rail of the pass schedule's tables, loaded only on the schedule page.
 */
const TableRail = defineAsyncComponent(async () => (await import('../tables/rail.ts')).TableRail)
/**
 * The scale of the codes a QARTOD column holds, loaded only on the gauge
 * series page, since it carries the manual's definition of every code.
 */
const FlagScale = defineAsyncComponent(async () => (await import('../tables/flags.ts')).FlagScale)
/**
 * The catalog of the kit, loaded only on the page that carries it, since it
 * sets every piece of the kit out at work.
 */
const KitCatalog = defineAsyncComponent(async () => (await import('../identity/kit/kit.ts')).KitCatalog)
/**
 * The network's cycle, loaded apart from the theme, since it carries the pass
 * schedule it plays.
 */
const NetworkCycle = defineAsyncComponent(async () => (await import('../front/cycle/cycle.ts')).NetworkCycle)
/**
 * The palette's widget, loaded only on the identity page, since its curve reads
 * each ramp step's lightness and contrast through culori.
 */
const Palette = defineAsyncComponent(async () => (await import('../identity/palette/palette.ts')).Palette)
/**
 * The promises each table's check keeps, loaded only on the page that sets
 * them, as the analysis graph is, since both lay the graph out through dagre.
 */
const TablePromises = defineAsyncComponent(async () =>
  (await import('../analysis/promises.ts')).TablePromises)
/**
 * One pass reduced to one height, loaded only on the heights page, since it
 * carries every sample of the pass it draws.
 */
const PassHeights = defineAsyncComponent(async () => (await import('../heights/heights.ts')).PassHeights)
/**
 * The NAVD 88 Offset's drawing, loaded only on the page that carries it, since
 * it reads the offsets the station catalog measures.
 */
const NavdOffset = defineAsyncComponent(async () => (await import('../offset/offset.ts')).NavdOffset)
/**
 * The pairing drawing, loaded only on the residuals page, since it carries
 * the window the comparison pairs a pass within.
 */
const PairingWindow = defineAsyncComponent(async () => (await import('../pairing/pairing.ts')).PairingWindow)
/**
 * The residuals figure, loaded only on the residuals page, since it carries
 * every gauge's summary of its residuals.
 */
const GaugeResiduals = defineAsyncComponent(async () => (await import('../residuals/residuals.ts')).GaugeResiduals)
/**
 * The ring map, loaded only on the schedule page, since it carries the pass
 * schedule the page draws from.
 */
const RingMap = defineAsyncComponent(async () => (await import('../schedule/ring/map.ts')).RingMap)
/**
 * The roles' widget, loaded only on the identity page, since the contrast its
 * cards give each role is measured through culori.
 */
const Roles   = defineAsyncComponent(async () => (await import('../identity/roles/roles.ts')).Roles)
/**
 * The series' widget, loaded only on the identity page, as each widget of
 * that page is.
 */
const Series  = defineAsyncComponent(async () => (await import('../identity/series/series.ts')).Series)
/**
 * The widget on how the title is built, loaded only on the identity page, as
 * each widget of that page is.
 */
const Title   = defineAsyncComponent(async () => (await import('../identity/title/title.ts')).Title)
const DRAWN: Record<Opening, (placed: Placed) => VNode> = {
  anchors         : anchors,
  cadence         : ways.cadence,
  calendar        : ({ words }) => h(Calendar, null, { default: words }),
  catalog         : ({ words }) => h(StationCatalog, null, { default: words }),
  clone           : ({ words }) => h(FreshClone, null, { default: words }),
  coast           : () => h(CoastMap),
  'command-line'  : () => h(CommandLine),
  cycle           : () => h(NetworkCycle),
  emblems         : ({ words }) => h(Emblems, null, { default: words }),
  establish       : () => h(loaded.EstablishZ),
  faces           : ({ words }) => h(Faces, null, { default: words }),
  flags           : ({ words }) => h(FlagScale, null, { default: words }),
  graph           : () => h(loaded.AnalysisGraph),
  identity        : ways.identity,
  inputs          : ({ words }) => inputs(words),
  install         : () => h(loaded.InstallTerminal),
  keyed           : ({ words }) => h(DataKey, null, { default: words }),
  kit             : ({ words }) => h(KitCatalog, null, { default: words }),
  lanes           : ({ words }) => h(FetchLanes, null, { default: words }),
  offset          : ({ words }) => h(NavdOffset, null, { default: words }),
  pairing         : () => h(PairingWindow),
  palette         : ({ words }) => h(Palette, null, { default: words }),
  pass            : () => h(PassHeights),
  plate           : ({ of }) => h(TablePlate, { of: of! }),
  promises        : () => h(TablePromises),
  rail            : ({ words }) => h(TableRail, null, { default: words }),
  residuals       : () => h(GaugeResiduals),
  'first-soundings' : () => h(loaded.FirstSoundings),
  ring            : ({ words }) => h(RingMap, null, { default: words }),
  roles           : ({ words }) => h(Roles, null, { default: words }),
  series          : () => h(Series),
  sources         : ({ at }) => sources(at),
  team            : ({ words }) => h(Team, null, { default: words }),
  title           : () => h(Title),
  'two-ways'      : ways.twoWays
}

/**
 * A way into each page that takes one source in full, other than the page it is
 * drawn under, numbered as the drawing and the table number them, so a reader
 * who has met the figure already knows what each number stands for. The ways
 * stand in a navigation landmark of their own, since a page closes on them past
 * its main one.
 */
function sources(at?: string): VNode {
  return h('nav', { 'aria-label': 'Error sources', 'class': 'tm-sources' }, besides(at).map(source =>
    h('a', { class: 'tm-source', href: withBase(source.page) }, [
      h('span', { class: 'tm-caps tm-source-number' }, String(source.number).padStart(2, '0')),
      h('span', { class: 'tm-source-title' }, source.title),
      h('p', {}, source.says)
    ])))
}

/**
 * The drawing a page opens or closes on, or one a section carries.
 *
 * Args:
 *   named  : The drawing the page's frontmatter or the rule placing it names,
 *     which is absent on most pages.
 *   placed : Which page it is drawn under, which the rail of sources reads so
 *     it never leads back to the page a reader is already on, and the words of
 *     the section it wraps.
 */
export const opening = (named: unknown, placed: Placed = {}): VNode | null =>
  typeof named === 'string' && Object.hasOwn(DRAWN, named) ? DRAWN[named as Opening](placed) : null
