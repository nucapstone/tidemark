import { type VNode, defineAsyncComponent } from 'vue'

import type { Opening } from '../../../lib/shared/site/content-schemas.ts'
import { anchors }      from '../network/anchors.tsx'
import { CoastMap }     from '../gauges/map/coast-map.tsx'
import * as loaded      from './loaded.ts'
import { sources }      from './sources.tsx'
import { inputs }       from '../front/inputs/inputs.tsx'
import { Team }         from '../front/team/team.tsx'
import * as ways        from '../network/ways.tsx'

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
const Calendar = defineAsyncComponent(async () => (await import('../schedule/calendar/calendar.tsx')).Calendar)
/**
 * The Station Catalog's figure, loaded only on the page that carries it, since
 * it draws the coast and reads every column the catalog writes.
 */
const StationCatalog = defineAsyncComponent(async () =>
  (await import('../catalog/catalog.tsx')).StationCatalog)
/**
 * The figure of a fresh clone, loaded only on the Data overview, since
 * it draws each instrument and wires every kind of data to its services.
 */
const FreshClone = defineAsyncComponent(async () => (await import('../data/clone.tsx')).FreshClone)
/**
 * The command panel, loaded only on the page that carries it, since it reads
 * every subcommand the command reference holds.
 */
const CommandLine = defineAsyncComponent(async () => (await import('../command/line/line.tsx')).CommandLine)
/**
 * The marks' widget, loaded only on the identity page, since it carries each
 * mark's file inline.
 */
const Emblems = defineAsyncComponent(async () => (await import('../identity/emblems/emblems.tsx')).Emblems)
/**
 * The faces' widget, loaded only on the identity page, as every widget of that
 * page is.
 */
const Faces   = defineAsyncComponent(async () => (await import('../identity/faces/faces.tsx')).Faces)
/**
 * The fetch's lanes, loaded only on the series page, the one page that sets
 * them.
 */
const FetchLanes = defineAsyncComponent(async () => (await import('../gauges/lanes/lanes.tsx')).FetchLanes)
/**
 * The key of the columns the tables join on, loaded only on the Data
 * overview, the one page that sets it.
 */
const DataKey = defineAsyncComponent(async () => (await import('../tables/keyed.tsx')).DataKey)
/**
 * The plate opening the section that sets out one table, loaded only on the
 * pages that set out the tables.
 */
const TablePlate = defineAsyncComponent(async () => (await import('../tables/plate.tsx')).TablePlate)
/**
 * The rail of the pass schedule's tables, loaded only on the schedule page.
 */
const TableRail = defineAsyncComponent(async () => (await import('../tables/rail.tsx')).TableRail)
/**
 * The scale of the codes a QARTOD column holds, loaded only on the gauge
 * series page, since it carries the manual's definition of every code.
 */
const FlagScale = defineAsyncComponent(async () => (await import('../tables/flags.tsx')).FlagScale)
/**
 * The catalog of the kit, loaded only on the page that carries it, since it
 * sets every piece of the kit out at work.
 */
const KitCatalog = defineAsyncComponent(async () => (await import('../identity/kit/kit.tsx')).KitCatalog)
/**
 * The network's cycle, loaded apart from the theme, since it carries the pass
 * schedule it plays.
 */
const NetworkCycle = defineAsyncComponent(async () => (await import('../front/cycle/cycle.tsx')).NetworkCycle)
/**
 * The palette's widget, loaded only on the identity page, since its curve reads
 * each ramp step's lightness and contrast through culori.
 */
const Palette = defineAsyncComponent(async () => (await import('../identity/palette/palette.tsx')).Palette)
/**
 * The promises each table's check keeps, loaded only on the page that sets
 * them, as the analysis graph is, since both lay the graph out through dagre.
 */
const TablePromises = defineAsyncComponent(async () =>
  (await import('../analysis/promises.tsx')).TablePromises)
/**
 * One pass reduced to one height, loaded only on the heights page, since it
 * carries every sample of the pass it draws.
 */
const PassHeights = defineAsyncComponent(async () => (await import('../heights/heights.tsx')).PassHeights)
/**
 * The sandbox's cabinet, loaded only on the sandbox page, since it draws every
 * visual that reads data on its glass.
 */
const Cabinet = defineAsyncComponent(async () => (await import('../sandbox/cabinet.tsx')).Cabinet)
/**
 * The NAVD 88 Offset's drawing, loaded only on the page that carries it, since
 * it reads the offsets the station catalog measures.
 */
const NavdOffset = defineAsyncComponent(async () => (await import('../offset/offset.tsx')).NavdOffset)
/**
 * The ring map, loaded only on the schedule page, since it carries the pass
 * schedule the page draws from.
 */
const RingMap = defineAsyncComponent(async () => (await import('../schedule/ring/map.tsx')).RingMap)
/**
 * The roles' widget, loaded only on the identity page, since the contrast its
 * cards give each role is measured through culori.
 */
const Roles   = defineAsyncComponent(async () => (await import('../identity/roles/roles.tsx')).Roles)
/**
 * The series' widget, loaded only on the identity page, as each widget of
 * that page is.
 */
const Series  = defineAsyncComponent(async () => (await import('../identity/series/series.tsx')).Series)
/**
 * The widget on how the title is built, loaded only on the identity page, as
 * each widget of that page is.
 */
const Title   = defineAsyncComponent(async () => (await import('../identity/title/title.tsx')).Title)
const DRAWN: Record<Opening, (placed: Placed) => VNode> = {
  anchors         : anchors,
  cadence         : ways.cadence,
  calendar        : ({ words }) => <Calendar>{{ default: words }}</Calendar>,
  catalog         : ({ words }) => <StationCatalog>{{ default: words }}</StationCatalog>,
  clone           : ({ words }) => <FreshClone>{{ default: words }}</FreshClone>,
  coast           : () => <CoastMap />,
  'command-line'  : () => <CommandLine />,
  cycle           : () => <NetworkCycle />,
  emblems         : ({ words }) => <Emblems>{{ default: words }}</Emblems>,
  establish       : () => <loaded.EstablishZ />,
  faces           : ({ words }) => <Faces>{{ default: words }}</Faces>,
  flags           : ({ words }) => <FlagScale>{{ default: words }}</FlagScale>,
  graph           : () => <loaded.AnalysisGraph />,
  identity        : ways.identity,
  inputs          : ({ words }) => inputs(words),
  install         : () => <loaded.InstallTerminal />,
  keyed           : ({ words }) => <DataKey>{{ default: words }}</DataKey>,
  kit             : ({ words }) => <KitCatalog>{{ default: words }}</KitCatalog>,
  lanes           : ({ words }) => <FetchLanes>{{ default: words }}</FetchLanes>,
  offset          : ({ words }) => <NavdOffset>{{ default: words }}</NavdOffset>,
  palette         : ({ words }) => <Palette>{{ default: words }}</Palette>,
  pass            : () => <PassHeights />,
  plate           : ({ of }) => <TablePlate of={of!} />,
  promises        : () => <TablePromises />,
  rail            : ({ words }) => <TableRail>{{ default: words }}</TableRail>,
  'first-soundings' : () => <loaded.FirstSoundings />,
  ring            : ({ words }) => <RingMap>{{ default: words }}</RingMap>,
  roles           : ({ words }) => <Roles>{{ default: words }}</Roles>,
  sandbox         : () => <Cabinet />,
  series          : () => <Series />,
  sources         : ({ at }) => sources(at),
  team            : ({ words }) => <Team>{{ default: words }}</Team>,
  title           : () => <Title />,
  'two-ways'      : ways.twoWays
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
