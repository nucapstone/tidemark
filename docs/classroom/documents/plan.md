# Plan

This plan covers how we reach the goal in [`proposal.md`](proposal.md), including the approach, who leads what, the weekly [releases](https://github.com/nucapstone/tidemark/releases), the risks, how the stakeholder is involved, and the website.

## Approach

The first half put the Surface Water and Ocean Topography (*SWOT*) satellite's water surface height *h* and each gauge's published water level on one vertical datum, the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*), to make the comparison the Coastal Dynamics Lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271) put first, with the NOAA and USGS gauges as the reference. The second half estimates the other two terms of $h + d = z$ at every gauge, the sensor's elevation *z* and its distance to the water *d*, so that each pass, each gauge reading, and each sensor elevation hold together as one system of measurements.

We estimate *z* through the joint fit the first proposal planned, read *d* back through the routes the published records open, and weigh a bounded set of other routes to both, checking every estimate against a survey it never used.

### The Joint Fit

Each time a SWOT pass crosses a gauge, the satellite measures *h* and the gauge measures *d*, and once the two readings are matched in time and place on NAVD 88, they add up to *z*. A single pass is noisy, though, because every gauge on that pass shares the satellite's error. That error follows a known pattern across the swath, the strip of water the satellite measures on each pass, and it is mostly a tilt and an offset[^dibarboure2022][^ubelmann2024], as **[The Satellite’s Reading](https://tidemark.fyi/studies/satellite)** describes. So, rather than estimate each gauge on its own, we fit every gauge and every pass together in one linear model:

$$
h + d = z + a + b\,x + \varepsilon
$$

- $z$ is the gauge's sensor elevation, one for each gauge, and the number we are after
- $a$ and $b$ are the offset and the tilt of each pass
- $x$ is how far across the swath the gauge sits
- $\varepsilon$ is everything else, including the smaller parts of the satellite's error, each 6 cm or less before correction, and the part of it that changes from pass to pass averages down over the 51 to 216 passes each covered gauge has seen so far

The NOAA stations and the USGS gauges, whose elevations an agency has already established, act as anchors. They fix the overall level and pin down the offset and the tilt of every pass that crosses one, and a gauge that two passes both cross carries that information on to a pass that misses every anchor. An error that stays fixed at a single gauge, such as a mistake in converting its readings to NAVD 88, ends up in that gauge's elevation, as **[Taking the Sources Together](https://tidemark.fyi/studies/errors#taking-the-sources-together)** explains.

No gauge publishes *d*, only its level $h_g = z_0 - d$, where $z_0$ is the sensor elevation the network subtracts each distance from, so the fit reads $h - h_g = (z - z_0) + a + b\,x + \varepsilon$. Each anchor's own term is held near zero within the uncertainty it carries, whereas each low-cost gauge's term measures the sensor elevation the passes set against the one the network uses. Wherever the network uses the gauge's survey, that term is the estimate less the survey.

We then check the result in two steps:

1. **Against the anchors**: We compare SWOT's height with each anchor's water surface elevation at the time of each pass, which measures SWOT's accuracy against the gauges the lab treats as truth, as published comparisons did along the US East and Gulf coasts and in the Severn Estuary[^fan2026][^lichtman2025].
2. **Against surveys we set aside**: We set aside each surveyed gauge in turn, estimate its elevation from its own passes and every other gauge without using its survey, and compare the two, reading the lab's survey record where it shares one and otherwise the elevation the gauge's published levels were computed from. The spread of those differences is the accuracy a new gauge could expect, which we compare with the **five centimeters** the survey protocol is designed to hold[^baranes2026]. Every estimate's uncertainty is checked against the same surveys, because a model's own error bars can come out too narrow[^padmanabhan2008][^piecuch2017].

The lab names two settings as mattering most, the radius around each gauge that a pass's samples are read from and the number of passes, since together they set how far from a gauge a sample still holds, and it judges the shape of that area to matter on a coast as broken as Maine's. A pass's height is the median of those samples, because the samples nearest the shore carry the most error, and each choice behind it is tuned on the held-out anchors in release 1.5.

Every step runs from a fresh clone through one recorded analysis graph, as **[The Analysis Graph](https://tidemark.fyi/methods/graph)** describes.

### The Gauges in the Fit

Dr. Baranes rated each low-cost gauge in three tiers from memory, since no record of the ratings exists, and on November 4 she sent how her colleagues surveyed five of the gauges she did not survey. A gauge rated high or lower quality enters the fit, where lower quality means a survey made with a lower grade technique, and a gauge the lab does not trust stays out.

| **Rating** | **Gauges** | **In the Fit** |
|---|---|---|
| High quality | *Fore River, Chebeague Island (rated very high, with a long gap during construction on its pier), Boothbay Harbor, the Damariscotta River (from Oct 28), Port Clyde (with a gap after a boat struck it, rated high again once it returns), Bucksport, Jordan's Pier, Jonesport, both Machias sensors, Kennebunkport, Fort Popham, and the Apprenticeshop (the last two surveyed from a base station on a benchmark)* | Yes |
| Lower quality | *York and the Maine Maritime Museum, each surveyed with a lower grade technique, and Stonington Harbor and Rockland Public Landing, each surveyed through a real-time network, which the lab believes but has not confirmed for Rockland Public Landing* | Yes |
| Not trusted | *Scarborough, for its data, the GMRI Pier, and Back River Bridge and Bowdoinham, which sit too far up their rivers* | No |
| Pending | *Lindsey Brook in Rockland, which she has not rated yet* | Once she rates it |

Every NOAA station still operating enters as an anchor, Portland among them, and Camp Ellis on the Saco stays the one USGS anchor, whereas the three USGS gauges up the Kennebec at Augusta, Gardiner, and Hallowell stay out, since they sit inland. Bar Harbor's datum table lists no NAVD 88, so the station enters through bench mark `K 22`, whose NGS datasheet and CO-OPS bench mark sheet put mean lower low water at −1.821 m on NAVD 88, as **[The NAVD 88 Offset](https://tidemark.fyi/data/stations#the-navd-88-offset)** sets out. That height agrees to 1 mm with the tie the lab gave, which puts NAVD 88 5.972 ft (*1.820 m*) above mean lower low water.

### Routes to the Distance

At a new gauge, *d* is the sensor's own reading, whereas at the gauges already running, the network publishes only $h_g$, so *d* comes back as $z_0 - h_g$ wherever $z_0$ is known on the reading's date. The published records open these routes to it:

1. **The dashboard's thresholds**: Each Hohonu gauge's page on the [Hohonu dashboard](https://dashboard.hohonu.io/) gives its flood thresholds both above NAVD 88 and as a distance to the water, and each pair adds up to $z_0$ within 0.01 ft wherever the installation history behind the dashboard gives it, as **[The Surveyed Elevation](https://tidemark.fyi/data/stations#the-surveyed-elevation)** sets out. At Machias, each pair adds up to 0.16 ft more, but the lab, having corrected both Machias sensors, reads the thresholds as no measure of the offset and confirms the radar's 16.69 ft, the 5.087 m [The Machias Sensors](#the-machias-sensors) lists from 2025-10-20, so the Machias caution comes off.
2. **The installation history**: The dashboard's backend dates each change of $z_0$ for eleven of the fifteen Hohonu gauges, which the record of the lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271) gives and [The Machias Sensors](#the-machias-sensors) lists for Machias, so each reading takes the elevation in force on its date.
3. **The level a sensor reports with no water beneath it**: A sensor that loses the water reports a level fixed at $z_0$, as the Machias ultrasonic does near low tide each summer, so the value those readings share gives the elevation in force without the dashboard. [#164](https://github.com/nucapstone/tidemark/issues/164) screens the same readings out of the comparison.

The gauges Greenstream and Brown University run have no dashboard page, so their *d* rests on raw distance readings no source publishes, and they stay in the comparison without a distance of their own. The anchors need no *d*, since each enters the fit at the elevation its agency established.

### Other Routes Weighed

Beside the joint fit, we weigh a bounded set of other routes to *z* and *d*, predictive ones among them. Each is weighed by what it needs that no source publishes, and each runs in the same held-out folds as the joint fit, kept only where its held-out estimates hold the five centimeters against a survey.

| **Route** | **What No Source Publishes** | **Kept If** |
|---|---|---|
| A median of each gauge's own passes, weighting each pass by its spread, with no network, in [#179](https://github.com/nucapstone/tidemark/issues/179) | *Nothing* | *Its held-out estimates hold the five centimeters, and it stays the baseline every other route is judged against either way* |
| A tide-referenced transfer, in [#178](https://github.com/nucapstone/tidemark/issues/178), which takes the FES tide off each pixel and adds back the tide fitted to the gauge's own record in [#167](https://github.com/nucapstone/tidemark/issues/167), so pixels farther out stand in for those beside a pier | *Nothing, since the tide fit reads the gauge's published record* | *Its held-out estimates hold the five centimeters and beat the plain median's at the anchors* |
| A model trained on each pass's conditions, such as wave height, distance from the coast, and position across the swath, by ridge regression and gradient boosting, in [#180](https://github.com/nucapstone/tidemark/issues/180) | *A survey at every gauge it learns from, which the lab holds* | *Its held-out estimates hold the five centimeters and improve by more than the smallest difference the surveyed gauges resolve* |
| The High Rate pixel cloud, in [#200](https://github.com/nucapstone/tidemark/issues/200), which held 13,458 usable samples within 2 km of Portland on one pass against Level 3's 41 | *Nothing, although its file lacks the ocean tide, the atmospheric correction, and the mean sea surface, which the Level 2 low rate files supply* | *Its held-out estimates hold the five centimeters, with heights spreading near a gauge no wider than Level 3's 3.5 cm* |
| A tidal datum computed from the gauge's own record and moved onto NAVD 88 through the offset NOAA's [VDatum](https://vdatum.noaa.gov/) models, which the network used at Machias for its forecasts[^baranes2026] | *A record of the whole tidal range, which a bed that drains at low water cuts short* | *Its error at the surveyed gauges stays inside five centimeters, against VDatum's stated 0.117 m at Bar Harbor in [#169](https://github.com/nucapstone/tidemark/issues/169) and its 32 cm miss at Bath, on a tidal river[^baranes2026]* |

## Prior Work

The Sloan Digital Sky Survey faced the same problem with its camera. It solved for every star and every night together from overlapping scans, then set the overall level with stars of known brightness[^padmanabhan2008], which is our problem with gauges in place of stars and passes in place of nights. A model of 36 tide gauges along the northeast coast of North America, including Portland, Bar Harbor, and Eastport, also treats the offset of each gauge's reference level as an unknown[^piecuch2017]. Closer to our data, a comparison of SWOT with NOAA gauges on NAVD 88 found each station off by an average amount of its own, from −37 to +25 cm as gauge minus SWOT[^fan2026], which is the per-gauge term our model estimates. Satellite altimetry has also caught jumps in the reference levels of established gauges[^ray2023], and we use it to set the level of a gauge that has none.

## Roles

Emma Morse is the team lead, and each of us leads the area our background suits best, with our full bios in [`bios.md`](bios.md).

### Emma Morse, Methods and Literature

- **Leads**: The estimation method, the literature review, which she shares with Kaylee, and reading the results
- **Work so far**: Led the literature review on [#1](https://github.com/nucapstone/tidemark/issues/1), adding the Lake Léman study of what an outlier filter is worth, brought the Severn Estuary findings to **[Studies](https://tidemark.fyi/studies/)** in [#64](https://github.com/nucapstone/tidemark/issues/64) and a shared guide to SWOT's Level 3 corrections and quality flags in [#65](https://github.com/nucapstone/tidemark/issues/65), chose the SWOT product by its usable samples near each gauge in [#69](https://github.com/nucapstone/tidemark/issues/69), and reduced each pass to one height at a gauge with its uncertainty in [#120](https://github.com/nucapstone/tidemark/issues/120)
- **Background**: Training in physics and computer science, and years of professional data engineering, which suit the statistical modeling, the vertical datums, and the data quality the estimate depends on

### James Parkington, Pipeline and Site

- **Leads**: The data pipeline, the analysis graph, the site, and the checks and weekly release in [`CONTRIBUTING.md`](../../../.github/CONTRIBUTING.md)
- **Work so far**: Proposed the joint model on [#1](https://github.com/nucapstone/tidemark/issues/1) and built the data fetches ([#49](https://github.com/nucapstone/tidemark/issues/49), [#50](https://github.com/nucapstone/tidemark/issues/50), [#81](https://github.com/nucapstone/tidemark/issues/81), [#95](https://github.com/nucapstone/tidemark/issues/95), [#121](https://github.com/nucapstone/tidemark/issues/121)), the station catalog ([#5](https://github.com/nucapstone/tidemark/issues/5)), the analysis graph and its run records ([#6](https://github.com/nucapstone/tidemark/issues/6), [#48](https://github.com/nucapstone/tidemark/issues/48)), the pass schedule and the network map ([#70](https://github.com/nucapstone/tidemark/issues/70), [#71](https://github.com/nucapstone/tidemark/issues/71)), the site and its sections ([#3](https://github.com/nucapstone/tidemark/issues/3), [#123](https://github.com/nucapstone/tidemark/issues/123)), the data each clone seeds from the weekly release ([#197](https://github.com/nucapstone/tidemark/issues/197)), and the one table of SWOT samples each analysis step reads ([#240](https://github.com/nucapstone/tidemark/issues/240), [#241](https://github.com/nucapstone/tidemark/issues/241))
- **Background**: Years leading data platforms and machine learning in industry, which suit the infrastructure, the reproducibility, and the scale the project grows into as each cycle adds passes

### Kaylee Faherty, Reproducibility, Modeling, and Documents

- **Leads**: Making sure every release runs from a fresh clone on every platform we support, and the team's documents
- **Contributes**: The literature review alongside Emma, and the estimation algorithm as it develops
- **Work so far**: Found the Windows problems in [#40](https://github.com/nucapstone/tidemark/issues/40) and [#42](https://github.com/nucapstone/tidemark/issues/42) that led to the **[On Windows](https://tidemark.fyi/reproduce/clone#on-windows)** setup guide, found the missing `jq` on a fresh WSL clone in [#96](https://github.com/nucapstone/tidemark/issues/96), added the team's bios and project summary in [#97](https://github.com/nucapstone/tidemark/issues/97), recorded the lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74) and gathered the questions for the next meeting in [#194](https://github.com/nucapstone/tidemark/issues/194), traced the Machias offset history behind [#161](https://github.com/nucapstone/tidemark/issues/161) and [#162](https://github.com/nucapstone/tidemark/issues/162), converted each SWOT pass height to NAVD 88 at its gauge in [#163](https://github.com/nucapstone/tidemark/issues/163), and set out the comparison of each pass with each gauge's level in [#164](https://github.com/nucapstone/tidemark/issues/164)
- **Background**: Training in chemical engineering and industrial R&D, alongside a master's in data science, which suit the measurement side of the comparison, the care a reproducible result takes, and the modeling

## Milestones

Each milestone ships as a weekly release, and every open issue sits in the one open [milestone](https://github.com/nucapstone/tidemark/milestones), moving to the next on each release day until a release ships it. From 1.2 on, each row lists the open issues it carries, ordered by the issues each depends on.

| **Release** | **Date** | **Scope** | **Leads** | **Issues** |
|---|---|---|---|---|
| [0.1](https://github.com/nucapstone/tidemark/releases/tag/0.1.0) | Sep 24 | *The repository and its checks, the station catalog, the analysis graph and its run records, the literature review, and the site* | James, with Emma | [Milestone 0.1](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.1) |
| [0.2](https://github.com/nucapstone/tidemark/releases/tag/0.2.0) | Oct 1 | *Every gauge's full water level series, the SWOT passes near the gauges, the pass schedule, the network map, and the team's bios and project summary* | James, with Kaylee | [Milestone 0.2](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.2) |
| [0.3](https://github.com/nucapstone/tidemark/releases/tag/0.3.0) | Oct 8 | *The gauge network drawn on the site and leading its front page, a shared guide to working with SWOT data, and an AVISO+ login beside the Earthdata one* | All three | [Milestone 0.3](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.3) |
| [0.4](https://github.com/nucapstone/tidemark/releases/tag/0.4.0) | Oct 15 | *Each NOAA station's water levels from the CO-OPS Data API, the SWOT product chosen by its usable samples near each gauge, the literature review's findings on **[Studies](https://tidemark.fyi/studies/)**, and the Machias offset history* | James, with Emma and Kaylee | [Milestone 0.4](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.4) |
| [1.0](https://github.com/nucapstone/tidemark/releases/tag/1.0.0) | Oct 24 | *Each pass reduced to one height at each gauge with its uncertainty and moved onto NAVD 88, each clone's data seeded from the weekly release, the package on Python 3.15, the Rockland gauges in the station catalog, and each section of the site given one purpose* | Emma, Kaylee, and James | [Milestone 1.0](https://github.com/nucapstone/tidemark/issues?q=milestone%3A1.0) |
| 1.1 | Oct 29 | *Every SWOT sample kept in one table, each analysis step keyed on its code, data, and settings, the USGS gauges' records from the USGS itself, what each source revises recorded with every source refreshed on demand, only the release tars whose data changed packed and uploaded, a citation for each data source the site shows, and this proposal and plan* | James, with Emma | [Milestone 1.1](https://github.com/nucapstone/tidemark/issues?q=milestone%3A1.1) |
| 1.2 | Nov 5 | *Each pass paired with each gauge's level at the same instant and screened, the residual summarized per gauge, the comparison set out on **[Methods](https://tidemark.fyi/methods/)**, every SWOT sample's distance to the coast from one coastline, and the design kit* | Kaylee, with Emma and James | [#164](https://github.com/nucapstone/tidemark/issues/164), [#172](https://github.com/nucapstone/tidemark/issues/172), [#215](https://github.com/nucapstone/tidemark/issues/215), [#183](https://github.com/nucapstone/tidemark/issues/183) |
| 1.3 | Nov 12 | *A findings section measuring how SWOT departs from each gauge, each gauge's tide fitted from its own record, an NAVD 88 offset for each gauge without a usable tie, the High Rate pixel cloud's usable samples at every gauge, and every widget on the kit* | James, with Emma and Kaylee | [#218](https://github.com/nucapstone/tidemark/issues/218), [#167](https://github.com/nucapstone/tidemark/issues/167), [#169](https://github.com/nucapstone/tidemark/issues/169), [#200](https://github.com/nucapstone/tidemark/issues/200), [#184](https://github.com/nucapstone/tidemark/issues/184) |
| 1.4 | Nov 19 | *The SWOT corrections kept against a gauge, Portland's NOAA water levels drawn against each pass, the jumps where SWOT's processing or a gauge's sensor changed, the temperature error at the ultrasonic gauges, and the Studies section tightened* | Emma, with James and Kaylee | [#170](https://github.com/nucapstone/tidemark/issues/170), [#173](https://github.com/nucapstone/tidemark/issues/173), [#219](https://github.com/nucapstone/tidemark/issues/219), [#195](https://github.com/nucapstone/tidemark/issues/195), [#208](https://github.com/nucapstone/tidemark/issues/208) |
| 1.5 | Dec 3 | *Each choice behind a pass's height tuned on the held-out anchors, the joint fit's sensor elevations and SWOT's accuracy at every gauge, each gauge's distance to the water read back from the elevation the network uses, and one week's release replayed on one page* | Emma, with Kaylee and James | [#178](https://github.com/nucapstone/tidemark/issues/178), [#179](https://github.com/nucapstone/tidemark/issues/179), [#213](https://github.com/nucapstone/tidemark/issues/213) |
| 1.6 | Dec 10 | *The disagreement between SWOT and the gauges split into its sources, the other routes to each sensor's elevation and distance weighed against the surveys, the README pointed at the site, and the team drawn on the home page* | Emma, with Kaylee and James | [#180](https://github.com/nucapstone/tidemark/issues/180), [#174](https://github.com/nucapstone/tidemark/issues/174), [#239](https://github.com/nucapstone/tidemark/issues/239) |

## Timeline

Releases continue weekly through the semester, and the course dates line up with them as follows.

| **Date** | **Due** | **Release** |
|---|---|---|
| Oct 8 | *The first proposal, made up of the proposal, this plan, the EDA, and the literature review* | 0.3 |
| Oct 15 | *The repository's first version* | 0.4 |
| Oct 22 | *The first version's video presentation* | 1.0, published Oct 24 |
| Oct 29 | *The second proposal, planning the second half, and peer review* | 1.1 |
| Nov 5 | *Our response to peer review* | 1.2 |
| Nov 12 | *A progress report* | 1.3 |
| Nov 19 | *A check that the repository reproduces from a fresh clone* | 1.4 |
| Nov 26 | *No class and no release* | None |
| Dec 3 | *A progress report* | 1.5 |
| Dec 10 | *The final presentation, the final report, and the reproducible repository and site* | 1.6 |

In the second half, we update the estimates each week as new passes come in and as the stakeholder's records arrive.

## Risks

### Retired in the First Half

| **Risk** | **What Retired It** |
|---|---|
| The gauges publish water levels, not the distance *d* | *The lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271), which let the comparison run on each gauge's published level with no distance readings, while the second half reads each distance back from those levels through the [Routes to the Distance](#routes-to-the-distance)* |
| The sensor elevation the network uses changed partway through a record | *The lab's answer on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271) that the levels NERACOOS, NOAA, and USGS publish account for each time a sensor was moved, replaced, or re-leveled, and the published levels at [Machias](#the-machias-sensors) move no more than a few centimeters against Cutler at either change. [#219](https://github.com/nucapstone/tidemark/issues/219) still checks each known change for the kind of jump satellite altimetry has found where a sensor was reinstalled or replaced[^ray2023]* |
| The surveys arrive late | *The lab's report on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271) that every gauge it installed was surveyed, with the records available where the check needs them* |
| Few good SWOT samples lie near a gauge | *The product choice in [#69](https://github.com/nucapstone/tidemark/issues/69) and the fallback to Level 2 in [#120](https://github.com/nucapstone/tidemark/issues/120), both of which **[Choosing a Level](https://tidemark.fyi/methods/heights#choosing-a-level)** covers* |

### Open in the Second Half

| **Risk** | **Plan** |
|---|---|
| Few anchors can set the overall level | *NOAA removed Wells before SWOT's 21-day orbit began, and no pass covers the three USGS gauges on the Kennebec, which the lab leaves out as inland. Bar Harbor enters at the offset [#169](https://github.com/nucapstone/tidemark/issues/169) measures from the NGS and CO-OPS sheets of bench mark `K 22`, within 1 mm of the tie the lab gave, and checks against VDatum. Camp Ellis enters at the uncertainty its agency states, as #169 carries it. That leaves Eastport, Cutler, Portland, Seavey Island, Camp Ellis, and Bar Harbor, each with an uncertainty of its own, and the lab takes every NOAA station as sound* |
| The seven Kennebec gauges sit in the gap beneath the satellite | *Only Fort Popham, at the river's mouth, and Back River Bridge have SWOT heights within the default 5 km search radius, as **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** shows, and the lab leaves Back River Bridge out, so Fort Popham, which the lab rates high, is the one left, while Camp Ellis, on the Saco, is the only USGS anchor a pass covers* |
| The midcoast gauges sit on the half of passes 313 and 548 that no anchor shares | *Boothbay Harbor, the Damariscotta River, Port Clyde, and the Apprenticeshop take each pass's level from the other half of the swath, so any difference in offset between the two halves stays in their estimates, and the survey check measures it wherever one of them is surveyed* |
| A gauge's own passes cannot pin down their offset and tilt | *Each pass's offset and tilt rest on the anchors it crosses, or on gauges it shares with passes that cross one, so the gauges a single pass number covers, listed in **[One Pass Number Alone](https://tidemark.fyi/methods/schedule#one-pass-number-alone)**, have the fewest such ties* |
| A gauge reads its dry bed at low tide | *Drop those readings from the tide fit in [#167](https://github.com/nucapstone/tidemark/issues/167) and from the pairs in [#164](https://github.com/nucapstone/tidemark/issues/164), as at Fore River, whose [dashboard page](https://dashboard.hohonu.io/station/hohonu-191) notes the sensor has no water beneath it at a spring low tide* |
| The distance *d* is known only where the network's sensor elevation is | *Take each Hohonu gauge's elevation as [Routes to the Distance](#routes-to-the-distance) lists, and keep the other low-cost gauges in the comparison without a distance of their own* |
| The lab's ratings of the gauges rest on memory, and one gauge awaits its rating | *Keep the ratings in [The Gauges in the Fit](#the-gauges-in-the-fit) as the lab gives them, settle the pending one at the next meeting, and set each held-out gauge's difference from its survey beside its rating, so a survey made with a lower grade technique shows in that difference* |
| AVISO's Level 3 samples cannot be published in raw form | *Proceed with Level 3 as the lab directs, keeping its samples within the private repository and its releases, and show on any page only what the analysis derives from them* |
| The lab shares no survey record, or none the site may publish | *Check each held-out estimate against the elevation the gauge's published levels were computed from, which is its survey wherever the network applies one, as [#179](https://github.com/nucapstone/tidemark/issues/179) does, and publish a shared record only where the lab agrees, the question [#194](https://github.com/nucapstone/tidemark/issues/194) put to it* |
| An error fixed at one gauge looks exactly like an error in its survey | *Hold out each gauge in turn, so the spread of held-out differences measures what a new gauge would reach, and report how often each held-out elevation falls inside its interval, since fixing a coast model's datum offsets cut its 95 percent intervals' coverage from 96 to 77 percent on simulated data[^piecuch2017]* |
| An ultrasonic gauge's distance follows the air temperature | *Measure that error in [#195](https://github.com/nucapstone/tidemark/issues/195) from each ultrasonic gauge's own series against a radar sensor or a NOAA station reading the same water, and carry it in the joint fit's error term, while the lab moves to radar sensors where the tide range is larger. Over one stream, the sensor's own correction still left a swing following the air temperature[^panagopoulos2021]* |
| A gauge's passes may not settle its elevation within five centimeters | *Draw each target's convergence curve in [#179](https://github.com/nucapstone/tidemark/issues/179), the estimate after each pass in turn, which shows how many passes a gauge needs, starting with the gauges one pass number covers, which have seen 51 to 54 passes so far* |
| The work before the joint fit runs through a long chain of issues | *Order the releases by the issues each depends on, with [#164](https://github.com/nucapstone/tidemark/issues/164) first, and present each stage on the findings section as its release lands, so the second half reports results before the joint fit does* |

### The Machias Sensors

Both sensors at Machias were raised about a meter between 2024-09-27 and 2024-10-02, and a new sensor took over the radar's record from 2025-10-20. The installation history behind their [Hohonu dashboard](https://dashboard.hohonu.io/) pages gives the sensor elevation the network used in each period, above NAVD 88.

| **Sensor** | **Until 2024-09-27** | **From 2024-10-02** | **From 2025-10-20** |
|---|---|---|---|
| Radar | 4.212 m | 5.261 m | 5.087 m, under a new sensor |
| Ultrasonic | 4.121 m | 5.160 m | *Unchanged* |

The published levels move no more than a few centimeters against NOAA's gauge at Cutler at either change, where an elevation left unchanged would have shown a step of about a meter. More than 3,000 readings at each sensor between 2024-09-27 and 2024-10-02 carry a good flag although they stopped following the tide, so we drop them from the tide fit and from the pairs.

## Stakeholder Involvement

- Dr. Baranes reviews and approves the second proposal as she did the first, and we record her review on [#254](https://github.com/nucapstone/tidemark/issues/254).
- The Coastal Dynamics Lab replied to the questions in [#74](https://github.com/nucapstone/tidemark/issues/74), offering the survey records if the comparison needs them, a NERACOOS list of each gauge's install dates if it can find one, and help interpreting the errors at the low-cost gauges once we have results, and [#194](https://github.com/nucapstone/tidemark/issues/194) gathered the questions for the next meeting.
- At our meeting with the lab on Oct 22, Dr. Baranes rated each gauge, gave Bar Harbor's NAVD 88 tie, confirmed the Machias radar's elevation, and directed the work to AVISO's Level 3 product, and the next meeting, on Oct 29, takes up the gauges she has not rated yet.
- We set up each meeting, invite Professor Bogden to the first, and note in each check-in what changed in response to her feedback.
- She approves the site at [tidemark.fyi](https://tidemark.fyi/) as it stands, and any page reporting results from her network waits for her approval before it merges, since every merge to `main` publishes the site.

## Site Plans

- The site at [tidemark.fyi](https://tidemark.fyi/) is built from the repository's `docs/` folder with [VitePress](https://vitepress.dev/) and deployed through [GitHub Pages](https://docs.github.com/en/pages) on every merge to `main` that passes the checks in **[Before a Change Lands](https://tidemark.fyi/reproduce/gates)**. A Pages site is public even when the repository is private.
- **[Background](https://tidemark.fyi/background/)**, **[Data](https://tidemark.fyi/data/)**, **[Studies](https://tidemark.fyi/studies/)**, **[Methods](https://tidemark.fyi/methods/)**, and **[Reproduce](https://tidemark.fyi/reproduce/)** each open with a summary page, and the findings section [#218](https://github.com/nucapstone/tidemark/issues/218) opens presents each analysis stage's results as its release lands.
- The front page leads with the network map, and Portland's NOAA water levels drawn against each pass join it in [#173](https://github.com/nucapstone/tidemark/issues/173). Every figure on the site is redrawn by a task from a fresh clone.
- Dr. Baranes asked for drawings that outline the area each gauge reads SWOT's samples from as a polygon and show where each value came from, which the findings section's drawings take up.

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^panagopoulos2021]: Panagopoulos et al. 2021. "Assessment of an Ultrasonic Water Stage Monitoring Sensor Operating in an Urban Stream." *Sensors* 21(14): 4689. <https://doi.org/10.3390/s21144689>
