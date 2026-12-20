import { type VNode, defineAsyncComponent } from 'vue'

import { STARTING }     from '../../../lib/shared/site/constants.ts'
import type { Opening } from '../../../lib/shared/site/content-schemas.ts'
import * as findings    from './findings.ts'
import { drawnLater }   from './later.ts'
import * as loaded      from './loaded.ts'
import * as network     from './network.ts'
import * as previewed   from './previewed.ts'
import { sources }      from './sources.tsx'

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
 * The gauge map, loaded only on the page that carries it, since it draws the
 * coastline every gauge stands on.
 */
const CoastMap = defineAsyncComponent(async () => (await import('../../shared/coast-map.tsx')).CoastMap)
/**
 * The Credits of the Data overview, loaded only on that page, since it draws
 * the Gulf of Maine's coast on one of its posters.
 */
const Credits = defineAsyncComponent(async () => (await import('../credits/credits.tsx')).Credits)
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
 * The pairing drawing, loaded only on the residuals page, since it carries
 * the window the comparison pairs a pass within.
 */
const PairingWindow = defineAsyncComponent(async () => (await import('../pairing/pairing.tsx')).PairingWindow)
/** The panels of each transfer's best score at every radius, loaded only on the tuning page. */
const TransferPanels = defineAsyncComponent(async () => (await import('../tuning/transfers.tsx')).TransferPanels)
/**
 * The plate opening the section that sets out one table, loaded only on the
 * pages that set out the tables.
 */
const TablePlate = defineAsyncComponent(async () => (await import('../tables/plate.tsx')).TablePlate)
/** The rail of the pass schedule's tables, loaded only on the schedule page. */
const TableRail = defineAsyncComponent(async () => (await import('../tables/rail.tsx')).TableRail)
/**
 * The comparison at Maine State Pier, with Portland's passes and hourly
 * water levels loaded only where the figure appears.
 */
const Pier = defineAsyncComponent(async () => (await import('../front/pier/pier.tsx')).Pier)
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
 * them, as the analysis graph is, since both lay out every step of the graph.
 */
const TablePromises = defineAsyncComponent(async () =>
  (await import('../analysis/promises.tsx')).TablePromises)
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
/**
 * The Van de Casteele diagram, loaded only on the page on the water moving
 * between the readings, the one page that sets it.
 */
const VanDeCasteele = defineAsyncComponent(async () => (await import('../studies/water/water.tsx')).VanDeCasteele)
/**
 * What more passes do, loaded only on the page taking the sources together.
 */
const PassAveraging = defineAsyncComponent(async () => (await import('../studies/averaging/averaging.tsx')).PassAveraging)
/**
 * The four sources on one line, loaded only on the page that sets them side
 * by side, since it reads the page's own table.
 */
const FourSources = defineAsyncComponent(async () => (await import('../studies/sources/sources.tsx')).FourSources)
/**
 * The known shape across a swath, loaded only on the satellite's page, since
 * it carries the coast and the passes it draws.
 */
const SwathShape = defineAsyncComponent(async () => (await import('../studies/swath/swath.tsx')).SwathShape)
/**
 * The anchors a target shares a pass with, loaded only on the schedule page,
 * since it carries the pass schedule.
 */
const AnchorLattice = defineAsyncComponent(async () => (await import('../schedule/lattice/lattice.tsx')).AnchorLattice)
/**
 * A wrong height against the water, loaded only on the installed height's
 * page.
 */
const WrongHeight = defineAsyncComponent(async () => (await import('../studies/height/height.tsx')).WrongHeight)
/**
 * The air the sound travels through, loaded only on the gauge's page.
 */
const SoundAir = defineAsyncComponent(async () => (await import('../studies/gauge/gauge.tsx')).SoundAir)
/**
 * The CO-OPS throttle as a live toy fetch, loaded only on the series page.
 */
const CoopsThrottle = defineAsyncComponent(async () => (await import('../gauges/throttle/throttle.tsx')).CoopsThrottle)
/**
 * The search for an Unsmoothed window, loaded only on the SWOT page, since it
 * carries the coast and the pass schedule.
 */
const WindowSearch = defineAsyncComponent(async () => (await import('../swot/window/window.tsx')).WindowSearch)
/**
 * The level holding each column of the samples table, loaded only on the SWOT
 * page, the one page that sets the table out.
 */
const LevelHeld = defineAsyncComponent(async () => (await import('../tables/held.tsx')).LevelHeld)
/**
 * What a change of a setting recomputes, loaded only on the analysis graph's
 * page, since it lays out every step of the graph.
 */
const KeyRecompute = defineAsyncComponent(async () => (await import('../analysis/keys.tsx')).KeyRecompute)
/** The recorded talk, loaded apart from the page holding it. */
const RecordedTalk = defineAsyncComponent(async () => (await import('../talk/talk.tsx')).RecordedTalk)
/** The team and its partners, loaded only on the front page. */
const Team = defineAsyncComponent(async () => (await import('../front/team/team.tsx')).Team)
/** The two ways to establish a gauge's elevation, loaded only on the front page. */
const TwoWays = drawnLater(async () => (await import('../network/ways.tsx')).twoWays)
const DRAWN: Record<Opening, (placed: Placed) => VNode> = {
  anchors         : () => <network.Anchors />,
  averaging       : () => <PassAveraging />,
  cadence         : () => <network.Cadence />,
  calendar        : ({ words }) => <Calendar>{{ default: words }}</Calendar>,
  catalog         : ({ words }) => <StationCatalog>{{ default: words }}</StationCatalog>,
  clone           : ({ words }) => <FreshClone>{{ default: words }}</FreshClone>,
  coast           : () => <CoastMap />,
  brook           : () => <findings.BrookAgainstHarbor />,
  causes          : () => <findings.TwoCauses />,
  compared        : () => <network.PassesNeeded />,
  crossing        : ({ words }) => <findings.PassAcross>{{ default: words }}</findings.PassAcross>,
  'command-line'  : () => <CommandLine />,
  corrections     : ({ words }) => <findings.CorrectionsFilter>{{ default: words }}</findings.CorrectionsFilter>,
  credits         : ({ words }) => <Credits>{{ default: words }}</Credits>,
  cycle           : () => <NetworkCycle />,
  emblems         : ({ words }) => <Emblems>{{ default: words }}</Emblems>,
  establish       : () => <loaded.EstablishZ />,
  faces           : ({ words }) => <Faces>{{ default: words }}</Faces>,
  'four-sources'  : ({ words }) => <FourSources>{{ default: words }}</FourSources>,
  filter          : ({ of, words }) => of === 'lanes'
    ? <findings.LanesFilter>{{ default: words }}</findings.LanesFilter>
    : <findings.PageFilter>{{ default: words }}</findings.PageFilter>,
  flags           : ({ words }) => <FlagScale>{{ default: words }}</FlagScale>,
  graph           : () => <loaded.AnalysisGraph />,
  held            : ({ words }) => <LevelHeld>{{ default: words }}</LevelHeld>,
  identity        : () => <network.Identity />,
  install         : () => <loaded.InstallTerminal />,
  'portland-passes' : ({ words }) => <findings.PortlandPasses>{{ default: words }}</findings.PortlandPasses>,
  'tide-check'    : ({ words }) => <findings.NoaaCheck>{{ default: words }}</findings.NoaaCheck>,
  'tide-gaps'     : ({ words }) => <findings.GapMiss>{{ default: words }}</findings.GapMiss>,
  'tide-short'    : ({ words }) => <findings.ShortRecords>{{ default: words }}</findings.ShortRecords>,
  'two-datums'    : () => <network.TwoDatums />,
  jumps           : ({ words }) => <findings.ChangeJumps>{{ default: words }}</findings.ChangeJumps>,
  keyed           : ({ words }) => <DataKey>{{ default: words }}</DataKey>,
  kit             : ({ words }) => <KitCatalog>{{ default: words }}</KitCatalog>,
  lattice         : () => <AnchorLattice />,
  lanes           : ({ words }) => <FetchLanes>{{ default: words }}</FetchLanes>,
  offset          : ({ words }) => <NavdOffset>{{ default: words }}</NavdOffset>,
  pier            : ({ words }) => <Pier>{{ default: words }}</Pier>,
  pairing         : () => <PairingWindow />,
  transfers       : () => <TransferPanels />,
  palette         : ({ words }) => <Palette>{{ default: words }}</Palette>,
  'pass-lanes'    : ({ words }) => <findings.PassLanes>{{ default: words }}</findings.PassLanes>,
  'cycle-slots'   : ({ words }) => <findings.CycleSlots>{{ default: words }}</findings.CycleSlots>,
  'looks-kept'    : ({ words }) => <findings.LooksKept>{{ default: words }}</findings.LooksKept>,
  pass            : () => <previewed.PassHeights />,
  'pass-climb'    : () => <previewed.PassClimb />,
  'passes-kept'   : ({ words }) => <loaded.PassesKept>{{ default: words }}</loaded.PassesKept>,
  plate           : ({ of }) => <TablePlate of={of!} />,
  promises        : () => <TablePromises />,
  recompute       : () => <KeyRecompute />,
  rail            : ({ words }) => <TableRail>{{ default: words }}</TableRail>,
  ridges          : ({ words }) => <findings.GaugeRidges>{{ default: words }}</findings.GaugeRidges>,
  residuals       : ({ words }) => <previewed.GaugeResiduals>{{ default: words }}</previewed.GaugeResiduals>,
  'first-soundings' : () => <loaded.FirstSoundings />,
  ring            : ({ words }) => <RingMap>{{ default: words }}</RingMap>,
  roles           : ({ words }) => <Roles>{{ default: words }}</Roles>,
  sandbox         : () => <Cabinet />,
  series          : () => <Series />,
  sound           : () => <SoundAir />,
  sources         : ({ at }) => sources(at),
  spreads         : ({ words }) => <findings.SpreadPanels>{{ default: words }}</findings.SpreadPanels>,
  'spread-rings'  : ({ words }) => <findings.SpreadRings>{{ default: words }}</findings.SpreadRings>,
  swath           : () => <SwathShape />,
  talk            : () => <RecordedTalk />,
  team            : ({ words }) => <Team>{{ default: words }}</Team>,
  telescope       : ({ words }) => <findings.PassTelescope>{{ default: words }}</findings.PassTelescope>,
  throttle        : () => <CoopsThrottle />,
  tides           : () => <VanDeCasteele />,
  title           : () => <Title />,
  traced          : ({ words }) => <findings.GaugeGrouped>{{ default: words }}</findings.GaugeGrouped>,
  'two-ways'      : () => <TwoWays />,
  window          : () => <WindowSearch />,
  'wrong-height'  : () => <WrongHeight />,
  walkthrough     : ({ words }) =>
    <previewed.Walkthrough title={STARTING} widgets={previewed.PREVIEWS}>
      {{ default: words }}
    </previewed.Walkthrough>
}

/**
 * The drawing a page opens or closes on, or one a section carries.
 *
 * Args:
 *   named  : The drawing the page's frontmatter or placing rule names, if any.
 *   placed : The page it is drawn under, which the rail skips, and its words.
 */
export const opening = (named: unknown, placed: Placed = {}): VNode | null =>
  typeof named === 'string' && Object.hasOwn(DRAWN, named) ? DRAWN[named as Opening](placed) : null
